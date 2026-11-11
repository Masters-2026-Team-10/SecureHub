"""wrap ALTER TABLE scan_requests ADD COLUMN IF NOT EXISTS failure_reason text;

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0008"
down_revision = '0007'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('ALTER TABLE scan_requests ADD COLUMN IF NOT EXISTS failure_reason text;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
