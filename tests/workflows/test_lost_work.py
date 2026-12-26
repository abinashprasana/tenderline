"""Work must survive an interruption at the worst moment: after the data is committed, before the next step
knows about it."""

from __future__ import annotations

import time
import uuid
from datetime import UTC, date, datetime, timedelta

import psycopg
import pytest
from dbos import DBOS, SetEnqueueOptions
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from tenderline.agent.qualify import AgentUnavailable
from tenderline.config import get_settings
from tenderline.db import owner_session
from tenderline.matching import backfill_org, match_notice
from tenderline.notices import finish_run, ingest_batch, start_run
from tenderline.workflows import ingestion, maintenance, notice_events, opportunity, qualification
from tenderline.workflows.queues import QUEUE_ENRICH, QUEUE_INGEST
from tests.helpers import add_search, quiesce_workflows, raw_notice, reset_notice_tables, store, wait_for
from tests.workflows.fake_ted import FakeTed

pytestmark = pytest.mark.workflow


def query_rows(sql, **p):
    with owner_session() as s:
        return s.execute(text(sql), p).all()


def scalar(sql, **p):
    return query_rows(sql, **p)[0][0]


def run_now(workflow, *args):
    return DBOS.start_workflow(workflow, *args).get_result()


@pytest.fixture()
def clean(runtime):
    reset_notice_tables()
    yield
    quiesce_workflows()


@pytest.fixture()
def ted(clean, monkeypatch):
    server = FakeTed().start()
    monkeypatch.setenv("TED_BASE_URL", server.url)
    get_settings.cache_clear()
    ingestion.reset_ted_client()
    yield server
    server.stop()
    quiesce_workflows()
    monkeypatch.delenv("TED_BASE_URL")
    get_settings.cache_clear()
    ingestion.reset_ted_client()


def fail_first(monkeypatch, module, name, error, after=False):
    """Make module.name raise once: before doing its work, or after (the work is committed, the caller dies)."""
    real, calls = getattr(module, name), []

    def flaky(*args, **kwargs):
        calls.append(1)
        if len(calls) > 1:
            return real(*args, **kwargs)
        if after:
            real(*args, **kwargs)
        raise error

    monkeypatch.setattr(module, name, flaky)
    return calls


def lost_connection():
    return OperationalError("SELECT 1", {}, Exception("server closed the connection unexpectedly"))


def approve_no_bid(org, notice_id):
    proposal_id = uuid.uuid4()
    with owner_session() as s:
        s.execute(
            text(
                "INSERT INTO agent_proposals (id, organisation_id, notice_id, notice_version, action_type, payload, "
                "status, decided_at) VALUES (:i, :o, :n, 1, 'mark_no_bid', '{\"reason\": \"too small\"}', 'approved', "
                "now() - interval '5 minutes')"
            ),
            {"i": proposal_id, "o": org["org_id"], "n": notice_id},
        )
        s.execute(
            text(
                "INSERT INTO approvals (organisation_id, proposal_id, decision, decided_by) VALUES (:o,:i,'approved',:u)"
            ),
            {"o": org["org_id"], "i": proposal_id, "u": org["user_id"]},
        )
    return proposal_id


# ------------------------------------------------------------------ approved actions
def test_an_approved_action_that_crashed_is_run_again(clean, make_org, monkeypatch):
    from tenderline.workflows import runtime

    org = make_org()
    proposal_id = approve_no_bid(org, store(raw_notice()).notice_id)
    fail_first(monkeypatch, opportunity, "run_proposal", RuntimeError("process ran out of memory"))
    with pytest.raises(RuntimeError):
        runtime.start_execution(org["org_id"], proposal_id).get_result()
    assert scalar("SELECT status FROM agent_proposals WHERE id = :i", i=proposal_id) == "approved"

    run_now(maintenance.reconcile_approvals, datetime.now(UTC), None)
    wait_for(
        lambda: scalar("SELECT status FROM agent_proposals WHERE id = :i", i=proposal_id) == "executed",
        timeout=10,
        message="the approved action to run",
    )
    run_now(maintenance.reconcile_approvals, datetime.now(UTC), None)
    assert scalar("SELECT count(*) FROM audit_log WHERE action = 'proposal.executed'") == 1


def test_an_action_that_always_crashes_is_not_retried_for_ever(clean, make_org, monkeypatch):
    org = make_org()
    approve_no_bid(org, store(raw_notice()).notice_id)
    attempts = []

    def broken(*_):
        attempts.append(1)
        raise RuntimeError("always")

    monkeypatch.setattr(opportunity, "run_proposal", broken)
    for _ in range(9):
        run_now(maintenance.reconcile_approvals, datetime.now(UTC), None)
        quiesce_workflows()
    assert 2 <= len(attempts) <= 6


# ------------------------------------------------------------------ ingestion and matching
def test_a_page_stored_just_before_a_crash_is_still_matched(ted, make_org):
    add_search(make_org()["org_id"], cpv_codes=[], countries=["IRL"])
    run_id = start_run("ted", date(2026, 11, 1))
    page = ted._future(ted.p1)
    # The page and the cursor are committed, and the process dies before its notices are queued.
    ingest_batch(run_id, page["notices"], page["iterationNextToken"], 1, "buyer-country=IRL")
    assert scalar("SELECT count(*) FROM notices") == len(page["notices"])

    out = run_now(ingestion.ingest_ted_workflow, None)
    assert out["resumed"] and out["complete"]
    wait_for(lambda: scalar("SELECT count(*) FROM matches") == 4, timeout=15, message="matches from both pages")


def test_a_lost_connection_after_the_commit_does_not_lose_the_page(ted, make_org, monkeypatch):
    add_search(make_org()["org_id"], cpv_codes=[], countries=["IRL"])
    fail_first(monkeypatch, ingestion, "ingest_batch", lost_connection(), after=True)
    out = run_now(ingestion.ingest_ted_workflow, "2026-11-01")
    assert out["complete"]
    wait_for(lambda: scalar("SELECT count(*) FROM matches") == 4, timeout=15, message="matches from both pages")
    assert scalar("SELECT notices_new FROM ingestion_runs") == 4


def test_a_match_stored_just_before_a_crash_is_still_assessed(clean, make_org):
    org = make_org()
    search_id = add_search(org["org_id"])
    stored = store(raw_notice())
    assert match_notice(stored.notice_id)  # committed, then the process dies before queueing the assessment
    run_now(notice_events.process_notice_workflow, stored.event())
    wait_for(lambda: scalar("SELECT count(*) FROM matches WHERE qualified_at IS NOT NULL") == 1, timeout=15)

    with owner_session() as s:
        s.execute(text("UPDATE matches SET qualified_at = NULL"))
    assert len(backfill_org(org["org_id"], search_id)) == 1


def test_a_brief_database_outage_does_not_lose_a_notice(clean, make_org, monkeypatch):
    add_search(make_org()["org_id"])
    stored = store(raw_notice())
    fail_first(monkeypatch, notice_events, "match_notice", lost_connection())
    assert run_now(notice_events.process_notice_workflow, stored.event())["matches"] == 1


# ------------------------------------------------------------------ the assistant
def test_matches_the_assistant_missed_during_an_outage_are_assessed_later(clean, make_org, monkeypatch):
    org = make_org()
    add_search(org["org_id"])
    (org_id, match_id) = match_notice(store(raw_notice()).notice_id)[0]

    def unavailable(*_, **__):
        raise RuntimeError("no provider answered")

    with monkeypatch.context() as outage:
        outage.setattr(qualification, "qualify_match", unavailable)
        with pytest.raises(RuntimeError):
            run_now(qualification.qualify_workflow, str(org_id), str(match_id))
        assert issubclass(AgentUnavailable, Exception)
    run_now(maintenance.retry_missed_assessments, datetime.now(UTC), None)
    wait_for(lambda: scalar("SELECT count(*) FROM matches WHERE qualified_at IS NOT NULL") == 1, timeout=15)


# ------------------------------------------------------------------ a collection missed while the app was asleep
def test_a_missed_collection_is_skipped_when_a_newer_one_succeeded(ted):
    run_id = start_run("ted", date.today())  # noqa: DTZ011
    finish_run(run_id, "ok")
    run_now(ingestion.scheduled_ingestion, datetime.now(UTC) - timedelta(hours=5), "ted")
    assert ted.requests == []
    run_now(ingestion.scheduled_ingestion, datetime.now(UTC) + timedelta(seconds=1), "ted")
    assert ted.requests


# ------------------------------------------------------------------ work left behind by a deploy
def dbos_sql(sql, *params):
    with psycopg.connect(get_settings().dbos_system_database_url) as c:
        return c.execute(sql, params)


def test_queued_work_of_the_previous_release_is_taken_over(clean, make_org):
    add_search(make_org()["org_id"])
    stored = store(raw_notice())
    with SetEnqueueOptions(app_version="the-previous-release"):
        left = DBOS.enqueue_workflow(QUEUE_ENRICH, notice_events.process_notice_workflow, stored.event())
    time.sleep(3)
    assert scalar("SELECT count(*) FROM matches") == 0  # DBOS leaves other versions' work alone

    run_now(maintenance.adopt_stranded_work, datetime.now(UTC), None)
    wait_for(lambda: scalar("SELECT count(*) FROM matches WHERE qualified_at IS NOT NULL") == 1, timeout=15)
    assert left.get_status().status == "CANCELLED"


def test_a_collection_cut_off_by_a_deploy_does_not_block_the_next_one(ted):
    with SetEnqueueOptions(app_version="the-previous-release"):
        left = DBOS.enqueue_workflow(QUEUE_INGEST, ingestion.ingest_ted_workflow, "2026-11-01")
    dbos_sql("UPDATE dbos.workflow_status SET status = 'PENDING' WHERE workflow_uuid = %s", left.workflow_id)
    blocked = DBOS.enqueue_workflow(QUEUE_INGEST, ingestion.ingest_ted_workflow, "2026-11-01")
    time.sleep(4)
    assert blocked.get_status().status == "ENQUEUED"  # one collection at a time, and the dead one still counts

    run_now(maintenance.adopt_stranded_work, datetime.now(UTC), None)
    assert blocked.get_result()["complete"]
    # The cut-off collection was taken over as well; let it finish before the fake TED goes away.
    unfinished = ["ENQUEUED", "PENDING"]
    wait_for(lambda: not DBOS.list_workflows(name="ingest_ted_workflow", status=unfinished), message="takeover")
    assert left.get_status().status == "CANCELLED"
