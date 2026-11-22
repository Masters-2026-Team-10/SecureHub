"""wrap ALTER TABLE telegram_connections
  ADD COLUMN IF NOT EXISTS current_project_id uuid REFERENCES projects(id) ON DELETE SET NULL;

Revision ID: 0010
Revises: 0009
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0010"
down_revision = '0009'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('ALTER TABLE telegram_connections\n  ADD COLUMN IF NOT EXISTS current_project_id uuid REFERENCES projects(id) ON DELETE SET NULL;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
