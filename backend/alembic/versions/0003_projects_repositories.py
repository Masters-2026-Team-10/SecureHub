"""wrap CREATE TABLE IF NOT EXISTS repositories(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  clone_url text NOT NULL,
  default_branch text NOT NULL DEFAULT 'main',
  provider text NOT NULL DEFAULT 'GITHUB_PUBLIC',
  approved boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(project_id,clone_url)
);
CREATE INDEX IF NOT EXISTS repositories_project_idx ON repositories(project_id,created_at DESC);

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0003"
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS repositories(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,\n  name text NOT NULL,\n  clone_url text NOT NULL,\n  default_branch text NOT NULL DEFAULT 'main',\n  provider text NOT NULL DEFAULT 'GITHUB_PUBLIC',\n  approved boolean NOT NULL DEFAULT true,\n  created_by uuid NOT NULL REFERENCES users(id),\n  created_at timestamptz NOT NULL DEFAULT now(),\n  UNIQUE(project_id,clone_url)\n);")
    op.execute('CREATE INDEX IF NOT EXISTS repositories_project_idx ON repositories(project_id,created_at DESC);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
