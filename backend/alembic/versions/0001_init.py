"""Create the initial SecureHub schema.

Adds the pgcrypto extension and the users, projects, project_members,
scan_requests, findings, and comments tables, plus local demo seed rows when
the database is not the production environment.
"""
import os

from alembic import op

# revision identifiers, used by Alembic.
revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _demo_seed_enabled() -> bool:
    """Return whether local demo rows may be inserted by this migration."""

    return os.getenv("SECUREHUB_ENV", "local").strip().lower() != "production"


def upgrade() -> None:
    op.execute('CREATE EXTENSION IF NOT EXISTS pgcrypto;')
    op.execute('CREATE TABLE IF NOT EXISTS users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, display_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());')
    op.execute('CREATE TABLE IF NOT EXISTS projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());')
    op.execute("CREATE TABLE IF NOT EXISTS project_members(project_id uuid REFERENCES projects(id), user_id uuid REFERENCES users(id), role text NOT NULL CHECK(role IN ('OWNER','EDITOR','VIEWER')), PRIMARY KEY(project_id,user_id));")
    op.execute('CREATE TABLE IF NOT EXISTS scan_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), target_type text NOT NULL, target text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz);')
    op.execute("CREATE TABLE IF NOT EXISTS findings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), scan_id uuid NOT NULL REFERENCES scan_requests(id), scanner text NOT NULL, rule_id text NOT NULL, title text NOT NULL, severity text NOT NULL, location text, evidence jsonb NOT NULL DEFAULT '{}', review_state text NOT NULL DEFAULT 'NEEDS_REVIEW', assignee text, UNIQUE(scan_id,scanner,rule_id,location));")
    op.execute('CREATE TABLE IF NOT EXISTS comments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), finding_id uuid NOT NULL REFERENCES findings(id), author_id uuid NOT NULL REFERENCES users(id), body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());')
    if not _demo_seed_enabled():
        return
    op.execute("INSERT INTO users(email,display_name) VALUES ('owner@demo.local','Demo Owner'),('editor@demo.local','Demo Editor'),('viewer@demo.local','Demo Viewer') ON CONFLICT DO NOTHING;")
    op.execute("INSERT INTO projects(id,name) VALUES ('00000000-0000-0000-0000-000000000001','SecureHub Demo') ON CONFLICT DO NOTHING;")
    op.execute("INSERT INTO project_members(project_id,user_id,role) SELECT '00000000-0000-0000-0000-000000000001',id,CASE WHEN email LIKE 'owner%' THEN 'OWNER' WHEN email LIKE 'editor%' THEN 'EDITOR' ELSE 'VIEWER' END FROM users ON CONFLICT DO NOTHING;")


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
