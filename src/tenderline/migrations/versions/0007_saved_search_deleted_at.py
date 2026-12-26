"""expand: add saved_searches.deleted_at (backwards compatible)

Deleting a saved search that already has matches used to only deactivate it, so it stayed in the list. The
column is nullable, so the previous app version keeps working against the new schema.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("saved_searches", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("saved_searches", "deleted_at")
