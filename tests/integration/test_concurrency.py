"""Two things happening to the same tender at the same moment. Each test holds one transaction open while the
other runs into it, so the overlap is certain rather than a matter of luck."""

from __future__ import annotations

import threading
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, text

from tenderline.agent.tools import run_proposal
from tenderline.db import owner_session, tenant_session
from tenderline.models import AgentProposal, Opportunity
from tenderline.opportunities import ensure_opportunity
from tenderline.workflows import notice_events
from tests.helpers import raw_notice, reset_notice_tables, store


@pytest.fixture()
def tender(migrated_db, make_org):
    reset_notice_tables()
    org = make_org()
    return org["org_id"], org["user_id"], store(raw_notice()).notice_id


def approved(org_id, user_id, notice_id, action, payload="{}", status="approved") -> uuid.UUID:
    proposal_id = uuid.uuid4()
    with owner_session() as s:
        s.execute(
            text(
                "INSERT INTO agent_proposals (id, organisation_id, notice_id, notice_version, action_type, payload, "
                "status, decided_at) VALUES (:i, :o, :n, 1, :a, CAST(:p AS jsonb), :s, now())"
            ),
            {"i": proposal_id, "o": org_id, "n": notice_id, "a": action, "p": payload, "s": status},
        )
        if status == "approved":
            s.execute(
                text(
                    "INSERT INTO approvals (organisation_id, proposal_id, decision, decided_by) "
                    "VALUES (:o, :i, 'approved', :u)"
                ),
                {"o": org_id, "i": proposal_id, "u": user_id},
            )
    return proposal_id


class Overlap(threading.Thread):
    """Runs `work` while the caller's transaction is still open, and hands back its result or its exception."""

    def __init__(self, work):
        super().__init__(daemon=True)
        self.work, self.result, self.error = work, None, None
        self.start()
        time.sleep(1)  # long enough to reach the row the caller holds

    def run(self):
        try:
            self.result = self.work()
        except Exception as exc:  # noqa: BLE001
            self.error = exc

    def finish(self):
        self.join(20)
        assert not self.is_alive(), "still blocked"
        if self.error:
            raise self.error
        return self.result


def test_two_approved_actions_can_both_be_the_first_to_track_a_tender(tender):
    org_id, user_id, notice_id = tender
    reminders = approved(org_id, user_id, notice_id, "add_deadline_reminders", '{"days_before": [7]}')
    with tenant_session(org_id) as db:
        first, created = ensure_opportunity(db, org_id, notice_id, actor_type="human", actor_id=str(user_id))
        assert created
        other = Overlap(lambda: run_proposal(org_id, reminders))
        first_id = first.id
    outcome = other.finish()
    assert outcome["status"] == "executed"
    assert outcome["result"]["opportunity_id"] == str(first_id)
    with owner_session() as s:
        assert s.execute(text("SELECT count(*) FROM opportunities")).scalar() == 1
        assert s.execute(text("SELECT count(*) FROM deadlines WHERE kind = 'submission'")).scalar() == 1


def test_simultaneous_changes_to_one_tender_keep_both(tender):
    org_id, user_id, notice_id = tender
    with tenant_session(org_id) as db:
        ensure_opportunity(db, org_id, notice_id, actor_type="human", actor_id=str(user_id))
    draft = approved(
        org_id, user_id, notice_id, "draft_clarification_question", '{"question": "Is remote delivery allowed?"}'
    )
    with tenant_session(org_id) as db:
        opportunity, _ = ensure_opportunity(db, org_id, notice_id, actor_type="human", actor_id=str(user_id))
        opportunity.flags = {**opportunity.flags, "notice_changed": {"fields": ["deadline_at"]}}
        db.flush()
        other = Overlap(lambda: run_proposal(org_id, draft))
    assert other.finish()["status"] == "executed"
    with tenant_session(org_id) as db:
        flags = db.scalars(select(Opportunity.flags)).one()
    assert set(flags) == {"notice_changed", "clarification_drafts"}


def test_a_correction_does_not_overturn_a_decision_made_at_the_same_moment(tender):
    org_id, user_id, notice_id = tender
    proposal_id = approved(org_id, user_id, notice_id, "create_opportunity", status="pending")
    summary = {"orgs": 1, "cancelled": 0, "flagged": 0, "wake": []}
    with tenant_session(org_id) as db:
        proposal = db.execute(
            select(AgentProposal).where(AgentProposal.id == proposal_id).with_for_update()
        ).scalar_one()
        proposal.status = "approved"
        db.flush()
        new_deadline = datetime.now(UTC) + timedelta(days=60)
        other = Overlap(
            lambda: notice_events._apply_corrigendum_for(org_id, notice_id, 2, {}, [], new_deadline, summary)
        )
    other.finish()
    with tenant_session(org_id) as db:
        assert db.scalars(select(AgentProposal.status)).one() == "approved"
    assert summary["cancelled"] == 0
