"""wrap CREATE TABLE IF NOT EXISTS global_security_documents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  url text UNIQUE NOT NULL,
  content_type text NOT NULL,
  content_text text NOT NULL,
  content_sha256 text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS global_security_documents_created_idx
  ON global_security_documents(created_at DESC);

Revision ID: 0009
Revises: 0008
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0009"
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('CREATE TABLE IF NOT EXISTS global_security_documents(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  title text NOT NULL,\n  url text UNIQUE NOT NULL,\n  content_type text NOT NULL,\n  content_text text NOT NULL,\n  content_sha256 text NOT NULL,\n  fetched_at timestamptz NOT NULL DEFAULT now(),\n  created_by uuid NOT NULL REFERENCES users(id),\n  created_at timestamptz NOT NULL DEFAULT now()\n);')
    op.execute('CREATE INDEX IF NOT EXISTS global_security_documents_created_idx\n  ON global_security_documents(created_at DESC);')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
