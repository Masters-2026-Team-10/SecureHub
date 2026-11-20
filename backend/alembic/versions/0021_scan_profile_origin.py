"""wrap -- Preserve the origin of scans created from saved profiles without coupling
-- historical scan records to the lifetime of the profile itself.
ALTER TABLE scan_requests
  ADD COLUMN IF NOT EXISTS source_profile_id uuid
    REFERENCES scan_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS scan_requests_source_profile_idx
  ON scan_requests(source_profile_id, created_at DESC)
  WHERE source_profile_id IS NOT NULL;

Revision ID: 0021
Revises: 0020
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0021"
down_revision = '0020'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('-- Preserve the origin of scans created from saved profiles without coupling\n-- historical scan records to the lifetime of the profile itself.\nALTER TABLE scan_requests\n  ADD COLUMN IF NOT EXISTS source_profile_id uuid\n    REFERENCES scan_profiles(id) ON DELETE SET NULL;')
    op.execute('CREATE INDEX IF NOT EXISTS scan_requests_source_profile_idx\n  ON scan_requests(source_profile_id, created_at DESC)\n  WHERE source_profile_id IS NOT NULL;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
