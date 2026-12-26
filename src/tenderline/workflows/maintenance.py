"""Scheduled housekeeping: finish what a crash or a deploy interrupted, and delete what is no longer needed."""

from __future__ import annotations

import hashlib
import logging
import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from dbos import DBOS, SetWorkflowID
from sqlalchemy import text

from tenderline.config import get_settings
from tenderline.db import public_session, tenant_session
from tenderline.models import Match, Opportunity
from tenderline.opportunities import workflow_id_for
from tenderline.workflows.ingestion import ingest_ted_workflow, scheduled_ingestion
from tenderline.workflows.notice_events import process_notice_workflow
from tenderline.workflows.opportunity import execute_proposal_workflow, opportunity_workflow
from tenderline.workflows.qualification import backfill_workflow, qualify_workflow
from tenderline.workflows.queues import QUEUE_ENRICH, QUEUE_INGEST, QUEUE_QUALIFY
from tenderline.workflows.steps import db_step

log = logging.getLogger(__name__)

LIVE_STATUSES = {"PENDING", "ENQUEUED", "DELAYED"}
FINISHED_STATUSES = ["SUCCESS", "ERROR", "CANCELLED"]
MAX_EXECUTIONS = 5  # of one approved action
MAX_ASSESSMENTS = 12  # failed ones of one match, within ASSESSMENT_WINDOW_DAYS
ASSESSMENT_WINDOW_DAYS = 3


# ---------------------------------------------------------------- approvals whose execution never started
@db_step()
def find_unstarted_approvals(older_than_seconds: int) -> list[list[str]]:
    with public_session() as db:
        rows = db.execute(
            text("SELECT org_id, proposal_id FROM app_stale_approved_proposals(make_interval(secs => :s))"),
            {"s": older_than_seconds},
        ).all()
    return [[str(org_id), str(proposal_id)] for org_id, proposal_id in rows]


@DBOS.workflow()
def reconcile_approvals(scheduled_time: datetime, context: Any) -> None:
    """Run approved proposals that have not run yet.

    Either the process died between the approval and the start, or an execution started and failed, or it was
    parked by a deploy. DBOS hands back the existing workflow when an id is used again, so each further try
    needs its own id. `run_proposal` locks the proposal and runs it once, however many executions there are.
    """
    from tenderline.workflows.runtime import application_version

    for org_id, proposal_id in find_unstarted_approvals(60):
        first_id = f"exec-{proposal_id}"
        earlier = DBOS.list_workflows(workflow_id_prefix=first_id, load_input=False, load_output=False)
        if any(w.status in LIVE_STATUSES and w.app_version == application_version() for w in earlier):
            continue
        if len(earlier) >= MAX_EXECUTIONS:
            log.error(
                "approved proposal %s failed %d times and needs a person to look at it", proposal_id, len(earlier)
            )
            continue
        with SetWorkflowID(f"{first_id}-r{len(earlier)}" if earlier else first_id):
            DBOS.start_workflow(execute_proposal_workflow, org_id, proposal_id)


# ---------------------------------------------------------------- assessments that failed
@db_step()
def assessment_window_start() -> str:
    return (datetime.now(UTC) - timedelta(days=ASSESSMENT_WINDOW_DAYS)).isoformat()


@db_step()
def is_unassessed(org_id: str, match_id: str) -> bool:
    with tenant_session(org_id) as db:
        match = db.get(Match, uuid.UUID(match_id))
        return match is not None and match.qualified_at is None


@DBOS.workflow()
def retry_missed_assessments(scheduled_time: datetime, context: Any) -> None:
    """Ask the assistant again about matches it could not assess, for example while its provider was down."""
    failed = DBOS.list_workflows(
        name=qualify_workflow.__qualname__, status="ERROR", start_time=assessment_window_start(), load_output=False
    )
    failures = Counter((str(w.input["args"][0]), str(w.input["args"][1])) for w in failed if w.input)
    for (org_id, match_id), count in sorted(failures.items()):
        if count < MAX_ASSESSMENTS and is_unassessed(org_id, match_id):
            with SetWorkflowID(f"qualify-{org_id}-{match_id}-retry-{scheduled_time:%Y%m%d%H}"):
                DBOS.enqueue_workflow(QUEUE_QUALIFY, qualify_workflow, org_id, match_id)


# ---------------------------------------------------------------- opportunities with no live workflow
@db_step()
def list_open_opportunities() -> list[list[str]]:
    with public_session() as db:
        rows = db.execute(
            text("SELECT org_id, opportunity_id, workflow_id FROM app_open_opportunities(interval '2 minutes')")
        ).all()
    return [[str(org_id), str(opportunity_id), workflow_id or ""] for org_id, opportunity_id, workflow_id in rows]


@db_step()
def assign_new_workflow_id(org_id: str, opportunity_id: str) -> str:
    with tenant_session(org_id) as db:
        opportunity = db.get(Opportunity, uuid.UUID(opportunity_id), with_for_update=True)
        if opportunity is None:
            return ""
        generation = int(opportunity.flags.get("generation", 0)) + 1
        opportunity.flags = {**opportunity.flags, "generation": generation}
        opportunity.workflow_id = workflow_id_for(opportunity.id, generation)
        return opportunity.workflow_id


@DBOS.workflow()
def restart_orphaned_opportunity_workflows(scheduled_time: datetime, context: Any) -> None:
    """Give every open opportunity a live workflow on the running application version.

    DBOS only resumes workflows that were started by the same application version. After a deploy, the
    workflows of the previous version would stay parked forever and reminders would silently stop. This finds
    open opportunities without a live workflow on this version and starts a fresh one. Firing a reminder is
    exactly-once at the row level, so an overlap between an old and a new workflow is harmless.
    """
    from tenderline.workflows.runtime import application_version

    open_opportunities = list_open_opportunities()
    workflow_ids = [workflow_id for _, _, workflow_id in open_opportunities if workflow_id]
    live: set[str] = set()
    if workflow_ids:
        for status in DBOS.list_workflows(workflow_ids=workflow_ids, load_input=False, load_output=False):
            if status.status in LIVE_STATUSES and status.app_version == application_version():
                live.add(status.workflow_id)
    restarted = 0
    for org_id, opportunity_id, workflow_id in open_opportunities:
        if workflow_id in live:
            continue
        new_workflow_id = assign_new_workflow_id(org_id, opportunity_id)
        if not new_workflow_id:
            continue
        with SetWorkflowID(new_workflow_id):
            DBOS.start_workflow(opportunity_workflow, org_id, opportunity_id)
        restarted += 1
    if restarted:
        log.info("restarted %d opportunity workflows", restarted)


# ---------------------------------------------------------------- queued work left behind by a deploy
@DBOS.workflow()
def adopt_stranded_work(scheduled_time: datetime, context: Any) -> None:
    """Take over the queued and half-finished work of an earlier release.

    DBOS runs a workflow only on the version that queued it, so whatever was waiting when a deploy replaced the
    app would wait for ever. A collection that was running would also keep the only ingestion slot. Each one is
    queued again for this version and the old one cancelled. All of this work is safe to repeat.
    """
    from tenderline.workflows.runtime import application_version

    queues: dict[str, tuple[str, Any]] = {
        process_notice_workflow.__qualname__: (QUEUE_ENRICH, process_notice_workflow),
        backfill_workflow.__qualname__: (QUEUE_ENRICH, backfill_workflow),
        qualify_workflow.__qualname__: (QUEUE_QUALIFY, qualify_workflow),
    }
    collections = [ingest_ted_workflow.__qualname__, scheduled_ingestion.__qualname__]
    version = application_version()
    unfinished = DBOS.list_workflows(
        name=[*queues, *collections], status=sorted(LIVE_STATUSES), limit=1000, load_output=False
    )
    stranded = [w for w in unfinished if w.app_version and w.app_version != version and w.input]
    collecting = False
    for old in stranded:
        if old.name in collections:
            collecting = True  # one new collection continues from the saved cursor, however many were cut off
        else:
            queue_name, workflow = queues[old.name]
            inputs: Any = old.input
            digest = hashlib.sha256(f"{old.workflow_id}@{version}".encode()).hexdigest()[:32]
            with SetWorkflowID(f"adopted-{digest}"):
                DBOS.enqueue_workflow(queue_name, workflow, *inputs["args"], **inputs["kwargs"])
        DBOS.cancel_workflow(old.workflow_id)
    if collecting:
        DBOS.enqueue_workflow(QUEUE_INGEST, ingest_ted_workflow, None)
    if stranded:
        log.info("took over %d workflows from earlier releases", len(stranded))


# ---------------------------------------------------------------- retention
@db_step()
def purge_idempotency_keys(retention_days: int) -> int:
    with public_session() as db:
        deleted: int = db.execute(
            text("SELECT app_purge_idempotency_keys(make_interval(days => :d))"), {"d": retention_days}
        ).scalar_one()
    return deleted


@db_step()
def retention_cutoff(retention_days: int) -> str:
    return (datetime.now(UTC) - timedelta(days=retention_days)).isoformat()


@DBOS.workflow()
def purge_old_records(scheduled_time: datetime, context: Any) -> None:
    """Delete finished workflow records and idempotency keys past their retention period.

    Neither has any value once it is old, and the workflow tables otherwise grow without limit (a single load
    test left 43,000 rows). The audit log and notice versions are never touched.
    """
    settings = get_settings()
    keys = purge_idempotency_keys(settings.idempotency_key_retention_days)
    cutoff = retention_cutoff(settings.workflow_retention_days)
    finished = DBOS.list_workflows(
        status=FINISHED_STATUSES, end_time=cutoff, limit=5000, load_input=False, load_output=False
    )
    for status in finished:
        DBOS.delete_workflow(status.workflow_id)
    log.info("cleanup removed %d idempotency keys and %d finished workflows", keys, len(finished))
