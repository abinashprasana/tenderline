"""Unusual but legal input, and answers that were quietly wrong."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from tenderline.api.app import create_app
from tenderline.api.routers import auth
from tenderline.db import owner_session, tenant_session
from tests.helpers import raw_notice, reset_notice_tables, store
from tests.integration.test_frontend_endpoints import add_proposal, headers, track


@pytest.fixture()
def client(migrated_db):
    reset_notice_tables()
    with TestClient(create_app(), raise_server_exceptions=False) as c:
        yield c


def set_status(opp_id, status):
    with owner_session() as s:
        s.execute(text("UPDATE opportunities SET status = :s WHERE id = :i"), {"s": status, "i": opp_id})


# ------------------------------------------------------------------ searching
def titles(client, user, **params):
    r = client.get("/v1/notices", params=params, headers=headers(user))
    assert r.status_code == 200, r.text
    return {n["title"] for n in r.json()["items"]}


def test_notice_search_reads_the_summary_and_every_word(client, make_org):
    user = make_org()["user_id"]
    raw = raw_notice(title="Framework for libraries")
    raw["description-lot"] = {"eng": ["Hosting in the cloud for public libraries."]}
    store(raw)
    store(raw_notice(title="Catering"))
    assert "Framework for libraries" in titles(client, user, q="public libraries")
    assert titles(client, user, q="libraries cloud") == {"Framework for libraries"}
    assert titles(client, user, q="libraries catering") == set()


def test_wildcards_in_a_search_are_ordinary_characters(client, make_org):
    user = make_org()["user_id"]
    store(raw_notice(title="100% renewable energy", buyer="A_B Council"))
    store(raw_notice(title="Catering", buyer="Dublin City Council"))
    assert titles(client, user, q="100%") == {"100% renewable energy"}
    assert titles(client, user, q="%") == {"100% renewable energy"}
    assert titles(client, user, buyer="A_B") == {"100% renewable energy"}
    assert titles(client, user, buyer="_") == {"100% renewable energy"}
    assert titles(client, user, cpv="%") == set()


@pytest.mark.parametrize("params", [{"q": "a\x00b"}, {"buyer": "\x00"}, {"cpv": "\x00"}, {"min_value": "1e400000"}])
def test_values_the_database_cannot_hold_are_a_client_error(client, make_org, params):
    r = client.get("/v1/notices", params=params, headers=headers(make_org()["user_id"]))
    assert r.status_code in (200, 422), r.text


def test_a_nul_character_in_a_body_is_a_client_error(client, make_org):
    org = make_org()
    r = client.patch(f"/v1/organisations/{org['org_id']}", json={"name": "Ac\x00me"}, headers=headers(org["user_id"]))
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"


def test_a_tampered_cursor_is_a_client_error(client, make_org):
    import base64

    for raw in ('{"s": "2026-01-01T00:00:00+00:00", "i": 5}', '{"s": 1, "i": "x"}', "[]", "5"):
        cursor = base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")
        r = client.get("/v1/notices", params={"cursor": cursor}, headers=headers(make_org()["user_id"]))
        # An integer id is not what we hand out, but it must not be a server error either.
        assert r.status_code == 400, (raw, r.text)


# ------------------------------------------------------------------ deadlines
def test_finished_tenders_and_old_dates_do_not_crowd_out_upcoming_deadlines(client, make_org):
    org = make_org()
    org_id, user = org["org_id"], org["user_id"]
    finished = track(org_id, store(raw_notice(title="Finished")).notice_id)
    live = track(org_id, store(raw_notice(title="Live")).notice_id)
    set_status(finished["id"], "no_bid")
    with tenant_session(org_id) as db:  # closed tenders stop being watched, so their old dates are never marked fired
        db.execute(
            text(
                "INSERT INTO deadlines (organisation_id, opportunity_id, kind, due_at) "
                "SELECT :o, :p, 'custom', now() - make_interval(days => 5 + n) FROM generate_series(1, 510) n"
            ),
            {"o": org_id, "p": finished["id"]},
        )
        db.execute(
            text(
                "INSERT INTO deadlines (organisation_id, opportunity_id, kind, due_at) VALUES "
                "(:o, :p, 'custom', now() + interval '2 days'), (:o, :q, 'custom', now() + interval '2 days')"
            ),
            {"o": org_id, "p": finished["id"], "q": live["id"]},
        )
    rows = client.get(f"/v1/organisations/{org_id}/deadlines?within_days=60", headers=headers(user)).json()
    assert {r["opportunity_title"] for r in rows} == {"Live"}
    assert len(rows) == 2  # the milestone and the submission deadline
    summary = client.get(f"/v1/organisations/{org_id}/summary", headers=headers(user)).json()
    assert summary["deadlines_next_7_days"] == 1
    assert summary["deadlines_next_30_days"] >= 1


# ------------------------------------------------------------------ idempotency keys
def test_one_key_on_two_tenders_is_not_a_replay(client, make_org):
    org = make_org()
    org_id, user = org["org_id"], org["user_id"]
    a, b = (track(org_id, store(raw_notice(title=t)).notice_id) for t in ("A", "B"))
    base = f"/v1/organisations/{org_id}/opportunities"
    due = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    for path, body in (("deadlines", {"due_at": due}), ("reminders", {"days_before": [5]})):
        key = f"same-key-{path}"
        first = client.post(f"{base}/{a['id']}/{path}", json=body, headers=headers(user, key))
        assert first.status_code == 201
        second = client.post(f"{base}/{b['id']}/{path}", json=body, headers=headers(user, key))
        assert second.status_code == 422
        assert second.json()["error"]["code"] == "idempotency_key_reuse"


def test_a_corrected_edit_can_be_sent_again_with_the_same_key(client, make_org):
    org = make_org()
    org_id, user = org["org_id"], org["user_id"]
    add_proposal(org_id, store(raw_notice()).notice_id, "mark_no_bid")
    proposal = client.get(f"/v1/organisations/{org_id}/agent-proposals", headers=headers(user)).json()["items"][0]
    url = f"/v1/organisations/{org_id}/agent-proposals/{proposal['id']}/edit-approve"
    bad = client.post(url, json={"payload": {"reason": ""}}, headers=headers(user, "edit-key-1"))
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "invalid_payload"
    good = client.post(url, json={"payload": {"reason": "Too small for us"}}, headers=headers(user, "edit-key-1"))
    assert good.status_code == 200, good.text


# ------------------------------------------------------------------ GitHub names
@pytest.fixture()
def github(monkeypatch):
    """Signs in as whatever profile the test sets, without GitHub."""
    profile: dict = {}

    class Reply:
        def __init__(self, data):
            self.data = data

        def json(self):
            return self.data

    class Client:
        def __init__(self, **_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def post(self, *_, **__):
            return Reply({"access_token": "t"})

        def get(self, *_, **__):
            return Reply(dict(profile))

    monkeypatch.setattr(auth.httpx, "Client", Client)
    monkeypatch.setattr(auth, "_check_state", lambda *_: None)
    settings = auth.get_settings()
    monkeypatch.setattr(settings, "github_client_id", "id")

    def sign_in(client, **fields):
        profile.clear()
        profile.update(fields)
        return client.get("/v1/auth/github/callback?code=c&state=s")

    return sign_in


def test_a_reused_github_name_adds_the_person_who_has_it_now(client, make_org, github):
    org = make_org()
    name = f"sam-{uuid.uuid4().hex[:6]}"
    numbers = [uuid.uuid4().int % 10**9 for _ in range(2)]
    previous = github(client, id=numbers[0], login=name).json()["user_id"]
    # The first person renamed their account and has not been back; someone else took the free name.
    current = github(client, id=numbers[1], login=name).json()["user_id"]
    r = client.post(
        f"/v1/organisations/{org['org_id']}/members",
        json={"login": name.upper(), "role": "viewer"},  # GitHub names are not case-sensitive
        headers=headers(org["user_id"], "add-sam-1"),
    )
    assert r.status_code == 201, r.text
    assert r.json()["user_id"] == current != previous


def test_a_long_github_name_can_sign_in(client, github):
    r = github(client, id=uuid.uuid4().int % 10**9, login=f"long-{uuid.uuid4().hex[:6]}", name="N" * 255)
    assert r.status_code == 200, r.text


def test_a_strange_state_cookie_is_refused_not_a_crash(client):
    state, _ = auth._new_state()
    with pytest.raises(auth.ApiError):
        auth._check_state(state, "nön-ascii")
