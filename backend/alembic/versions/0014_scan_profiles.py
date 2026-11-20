"""wrap CREATE TABLE IF NOT EXISTS scan_profiles(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scan_type text NOT NULL CHECK(scan_type IN ('SAST','DAST')),
  name text NOT NULL,
  repository_id uuid REFERENCES repositories(id) ON DELETE CASCADE,
  target_url text,
  frequency text NOT NULL DEFAULT 'MANUAL' CHECK(frequency IN ('MANUAL','DAILY','WEEKLY','MONTHLY')),
  schedule_hour integer NOT NULL DEFAULT 2 CHECK(schedule_hour BETWEEN 0 AND 23),
  schedule_day integer NOT NULL DEFAULT 1 CHECK(schedule_day BETWEEN 1 AND 31),
  enabled boolean NOT NULL DEFAULT true,
  authorization_confirmed boolean NOT NULL DEFAULT false,
  next_run_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((scan_type='SAST' AND repository_id IS NOT NULL AND target_url IS NULL) OR (scan_type='DAST' AND repository_id IS NULL AND target_url IS NOT NULL AND authorization_confirmed=true))
);
CREATE INDEX IF NOT EXISTS scan_profiles_due_idx ON scan_profiles(next_run_at) WHERE enabled=true AND frequency<>'MANUAL';
CREATE UNIQUE INDEX IF NOT EXISTS scan_profiles_repo_unique ON scan_profiles(project_id,repository_id) WHERE repository_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS scan_profiles_url_unique ON scan_profiles(project_id,lower(target_url)) WHERE target_url IS NOT NULL;

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0014"
down_revision = '0013'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TABLE IF NOT EXISTS scan_profiles(\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,\n  scan_type text NOT NULL CHECK(scan_type IN ('SAST','DAST')),\n  name text NOT NULL,\n  repository_id uuid REFERENCES repositories(id) ON DELETE CASCADE,\n  target_url text,\n  frequency text NOT NULL DEFAULT 'MANUAL' CHECK(frequency IN ('MANUAL','DAILY','WEEKLY','MONTHLY')),\n  schedule_hour integer NOT NULL DEFAULT 2 CHECK(schedule_hour BETWEEN 0 AND 23),\n  schedule_day integer NOT NULL DEFAULT 1 CHECK(schedule_day BETWEEN 1 AND 31),\n  enabled boolean NOT NULL DEFAULT true,\n  authorization_confirmed boolean NOT NULL DEFAULT false,\n  next_run_at timestamptz,\n  created_by uuid NOT NULL REFERENCES users(id),\n  created_at timestamptz NOT NULL DEFAULT now(),\n  updated_at timestamptz NOT NULL DEFAULT now(),\n  CHECK((scan_type='SAST' AND repository_id IS NOT NULL AND target_url IS NULL) OR (scan_type='DAST' AND repository_id IS NULL AND target_url IS NOT NULL AND authorization_confirmed=true))\n);")
    op.execute("CREATE INDEX IF NOT EXISTS scan_profiles_due_idx ON scan_profiles(next_run_at) WHERE enabled=true AND frequency<>'MANUAL';")
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS scan_profiles_repo_unique ON scan_profiles(project_id,repository_id) WHERE repository_id IS NOT NULL;')
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS scan_profiles_url_unique ON scan_profiles(project_id,lower(target_url)) WHERE target_url IS NOT NULL;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
