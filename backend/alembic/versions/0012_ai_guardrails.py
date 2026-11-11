"""wrap CREATE TABLE IF NOT EXISTS project_ai_guardrails(
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  allow_hosted_ai boolean NOT NULL DEFAULT true,
  redact_secrets boolean NOT NULL DEFAULT true,
  require_human_review boolean NOT NULL DEFAULT true,
  max_findings integer NOT NULL DEFAULT 50 CHECK(max_findings BETWEEN 1 AND 100),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0012"
down_revision = '0011'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('CREATE TABLE IF NOT EXISTS project_ai_guardrails(\n  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,\n  allow_hosted_ai boolean NOT NULL DEFAULT true,\n  redact_secrets boolean NOT NULL DEFAULT true,\n  require_human_review boolean NOT NULL DEFAULT true,\n  max_findings integer NOT NULL DEFAULT 50 CHECK(max_findings BETWEEN 1 AND 100),\n  updated_by uuid NOT NULL REFERENCES users(id),\n  updated_at timestamptz NOT NULL DEFAULT now()\n);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
