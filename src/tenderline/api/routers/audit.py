from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from tenderline.api.deps import CanRead
from tenderline.models import AgentProposal, AuditLog, Deadline, Match, Notice, Opportunity, SavedSearch
from tenderline.pagination import paginate

router = APIRouter(prefix="/v1/organisations/{org_id}/audit-log", tags=["audit"])


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    occurred_at: datetime
    actor_type: str
    actor_id: str
    action: str
    entity_type: str
    entity_id: str
    before: dict[str, Any] | None
    after: dict[str, Any] | None
    trace_id: str | None
    subject: str | None = None  # what the entry is about, in words: a notice's title or a watchlist's name


class AuditPage(BaseModel):
    items: list[AuditOut]
    next_cursor: str | None


def _subjects(db: Session, rows: list[AuditLog]) -> dict[tuple[str, str], str]:
    """The notice title (or watchlist name) behind each entry, one query per kind. Things deleted since have none."""
    by_kind = {
        "match": select(Match.id, Notice.title).join(Notice, Notice.id == Match.notice_id),
        "agent_proposal": select(AgentProposal.id, Notice.title).join(Notice, Notice.id == AgentProposal.notice_id),
        "opportunity": select(Opportunity.id, Notice.title).join(Notice, Notice.id == Opportunity.notice_id),
        "deadline": select(Deadline.id, Notice.title)
        .join(Opportunity, Opportunity.id == Deadline.opportunity_id)
        .join(Notice, Notice.id == Opportunity.notice_id),
        "saved_search": select(SavedSearch.id, SavedSearch.name),
    }
    found: dict[tuple[str, str], str] = {}
    for kind, stmt in by_kind.items():
        ids = {uuid.UUID(row.entity_id) for row in rows if row.entity_type == kind}
        if ids:
            for entity_id, title in db.execute(stmt.where(stmt.selected_columns[0].in_(ids))):
                if title:
                    found[(kind, str(entity_id))] = title
    return found


@router.get("", response_model=AuditPage, summary="Read-only, filterable audit log (newest first)")
def list_audit(
    org_id: uuid.UUID,
    ctx: CanRead,
    action: str | None = None,
    action_prefix: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    actor_type: str | None = None,
    actor_id: str | None = None,
    trace_id: str | None = None,
    occurred_from: date | None = None,
    occurred_to: date | None = None,
    cursor: str | None = None,
    limit: int = 50,
) -> AuditPage:
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if action_prefix:
        stmt = stmt.where(AuditLog.action.startswith(action_prefix, autoescape=True))
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id)
    if actor_type:
        stmt = stmt.where(AuditLog.actor_type == actor_type)
    if actor_id:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if trace_id:
        stmt = stmt.where(AuditLog.trace_id == trace_id)
    if occurred_from:
        stmt = stmt.where(AuditLog.occurred_at >= occurred_from)
    if occurred_to:
        stmt = stmt.where(AuditLog.occurred_at < datetime.combine(occurred_to, datetime.max.time()))
    rows, nxt = paginate(ctx.db, stmt, AuditLog.occurred_at, AuditLog.id, cursor, limit)
    subjects = _subjects(ctx.db, rows)
    items = [
        AuditOut.model_validate(r).model_copy(update={"subject": subjects.get((r.entity_type, r.entity_id))})
        for r in rows
    ]
    return AuditPage(items=items, next_cursor=nxt)
