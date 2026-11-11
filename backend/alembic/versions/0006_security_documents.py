"""wrap CREATE TABLE IF NOT EXISTS security_documents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  url text NOT NULL,
  content_type text NOT NULL,
  content_text text NOT NULL,
  content_sha256 text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,url)
);
CREATE INDEX IF NOT EXISTS security_documents_project_idx ON security_documents(project_id,created_at DESC);

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0006"
down_revision = '0005'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('CREATE TABLE IF NOT EXISTS security_documents(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,\n  title text NOT NULL,\n  url text NOT NULL,\n  content_type text NOT NULL,\n  content_text text NOT NULL,\n  content_sha256 text NOT NULL,\n  fetched_at timestamptz NOT NULL DEFAULT now(),\n  created_by uuid NOT NULL REFERENCES users(id),\n  created_at timestamptz NOT NULL DEFAULT now(),\n  UNIQUE(project_id,url)\n);')
    op.execute('CREATE INDEX IF NOT EXISTS security_documents_project_idx ON security_documents(project_id,created_at DESC);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
