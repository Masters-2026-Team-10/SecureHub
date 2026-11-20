"""wrap -- Scanner types are registered by the platform and executed by isolated workers.
-- Profiles retain either an approved repository or an authorized URL target.
DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='scan_profiles'::regclass AND contype='c'
      AND (
        conname='scan_profiles_registered_target_check'
        OR pg_get_constraintdef(oid) ILIKE '%scan_type%'
      )
  LOOP
    EXECUTE format('ALTER TABLE scan_profiles DROP CONSTRAINT %I',constraint_name);
  END LOOP;
END $$;

ALTER TABLE scan_profiles
  ADD CONSTRAINT scan_profiles_registered_target_check CHECK (
    (repository_id IS NOT NULL AND target_url IS NULL)
    OR
    (repository_id IS NULL AND target_url IS NOT NULL AND authorization_confirmed=true)
  );

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0016"
down_revision = '0015'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("-- Scanner types are registered by the platform and executed by isolated workers.\n-- Profiles retain either an approved repository or an authorized URL target.\nDO $$\nDECLARE constraint_name text;\nBEGIN\n  FOR constraint_name IN\n    SELECT conname FROM pg_constraint\n    WHERE conrelid='scan_profiles'::regclass AND contype='c'\n      AND (\n        conname='scan_profiles_registered_target_check'\n        OR pg_get_constraintdef(oid) ILIKE '%scan_type%'\n      )\n  LOOP\n    EXECUTE format('ALTER TABLE scan_profiles DROP CONSTRAINT %I',constraint_name);\n  END LOOP;\nEND $$;")
    op.execute('ALTER TABLE scan_profiles\n  ADD CONSTRAINT scan_profiles_registered_target_check CHECK (\n    (repository_id IS NOT NULL AND target_url IS NULL)\n    OR\n    (repository_id IS NULL AND target_url IS NOT NULL AND authorization_confirmed=true)\n  );')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
