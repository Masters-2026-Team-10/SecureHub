"""wrap CREATE TABLE IF NOT EXISTS ai_analyses(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scan_id uuid REFERENCES scan_requests(id) ON DELETE CASCADE,
  finding_id uuid REFERENCES findings(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL CHECK(status IN ('COMPLETED','FAILED')),
  result jsonb NOT NULL DEFAULT '{}', usage jsonb NOT NULL DEFAULT '{}', error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(scan_id IS NOT NULL OR finding_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ai_analyses_project_scan_idx ON ai_analyses(project_id,scan_id,created_at DESC);
CREATE INDEX IF NOT EXISTS ai_analyses_project_finding_idx ON ai_analyses(project_id,finding_id,created_at DESC);

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0004"
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS ai_analyses(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,\n  scan_id uuid REFERENCES scan_requests(id) ON DELETE CASCADE,\n  finding_id uuid REFERENCES findings(id) ON DELETE CASCADE,\n  requested_by uuid NOT NULL REFERENCES users(id),\n  provider text NOT NULL,\n  model text NOT NULL,\n  status text NOT NULL CHECK(status IN ('COMPLETED','FAILED')),\n  result jsonb NOT NULL DEFAULT '{}', usage jsonb NOT NULL DEFAULT '{}', error text,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  CHECK(scan_id IS NOT NULL OR finding_id IS NOT NULL)\n);")
    op.execute('CREATE INDEX IF NOT EXISTS ai_analyses_project_scan_idx ON ai_analyses(project_id,scan_id,created_at DESC);')
    op.execute('CREATE INDEX IF NOT EXISTS ai_analyses_project_finding_idx ON ai_analyses(project_id,finding_id,created_at DESC);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
