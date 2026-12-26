"""indexes for the two newest-first lists that would otherwise read a whole table

Measured with 60,000 notices and 400,000 audit entries: the default notice list went from a full scan and sort
to reading one page of the index, and the same for one organisation's audit log, which only ever grows.

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_notices_created_at_id", "notices", ["created_at", "id"])
    op.create_index("ix_audit_log_org_occurred_at_id", "audit_log", ["organisation_id", "occurred_at", "id"])


def downgrade() -> None:
    op.drop_index("ix_audit_log_org_occurred_at_id", table_name="audit_log")
    op.drop_index("ix_notices_created_at_id", table_name="notices")
