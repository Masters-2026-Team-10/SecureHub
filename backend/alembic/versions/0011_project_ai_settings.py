"""wrap CREATE TABLE IF NOT EXISTS project_ai_settings(
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK(provider IN ('ollama','cloudflare','groq','demo')),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

Revision ID: 0011
Revises: 0010
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0011"
down_revision = '0010'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS project_ai_settings(\n  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,\n  provider text NOT NULL CHECK(provider IN ('ollama','cloudflare','groq','demo')),\n  updated_by uuid NOT NULL REFERENCES users(id),\n  updated_at timestamptz NOT NULL DEFAULT now()\n);")


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
