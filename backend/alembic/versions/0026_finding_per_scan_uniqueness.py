"""wrap -- Make finding uniqueness per scan, as doc 15 states, replacing the
-- per-attempt unique index from 0018 and the legacy scan/scanner/rule/location
-- unique constraint from 0001.

-- Re-runnable: the duplicate check, constraint drop, and index creation are
-- all safe to apply again. It fails loudly, before changing anything, if
-- existing rows already violate the per-scan rule; those rows must be
-- resolved manually (deleting a finding would cascade to finding_events and
-- ai_analyses, and fail where comments reference it).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM findings
    WHERE fingerprint IS NOT NULL
    GROUP BY project_id, scan_id, fingerprint
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'duplicate findings for (project_id, scan_id, fingerprint) exist; resolve them before upgrading to 0026';
  END IF;
END $$;

DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'findings'::regclass AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (scan_id, scanner, rule_id, location)'
  LOOP
    EXECUTE format('ALTER TABLE findings DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

DROP INDEX IF EXISTS findings_attempt_fingerprint_uq;

CREATE UNIQUE INDEX IF NOT EXISTS findings_project_scan_fingerprint_uq
  ON findings(project_id, scan_id, fingerprint);

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-15 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0026"
down_revision = '0025'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("-- Make finding uniqueness per scan, as doc 15 states, replacing the\n-- per-attempt unique index from 0018 and the legacy scan/scanner/rule/location\n-- unique constraint from 0001.\n\n-- Re-runnable: the duplicate check, constraint drop, and index creation are\n-- all safe to apply again. It fails loudly, before changing anything, if\n-- existing rows already violate the per-scan rule; those rows must be\n-- resolved manually (deleting a finding would cascade to finding_events and\n-- ai_analyses, and fail where comments reference it).\n\nDO $$\nBEGIN\n  IF EXISTS (\n    SELECT 1 FROM findings\n    WHERE fingerprint IS NOT NULL\n    GROUP BY project_id, scan_id, fingerprint\n    HAVING count(*) > 1\n  ) THEN\n    RAISE EXCEPTION 'duplicate findings for (project_id, scan_id, fingerprint) exist; resolve them before upgrading to 0026';\n  END IF;\nEND $$;")
    op.execute("DO $$\nDECLARE constraint_name text;\nBEGIN\n  FOR constraint_name IN\n    SELECT conname FROM pg_constraint\n    WHERE conrelid = 'findings'::regclass AND contype = 'u'\n      AND pg_get_constraintdef(oid) = 'UNIQUE (scan_id, scanner, rule_id, location)'\n  LOOP\n    EXECUTE format('ALTER TABLE findings DROP CONSTRAINT %I', constraint_name);\n  END LOOP;\nEND $$;")
    op.execute('DROP INDEX IF EXISTS findings_attempt_fingerprint_uq;')
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS findings_project_scan_fingerprint_uq\n  ON findings(project_id, scan_id, fingerprint);')


def downgrade() -> None:
    raise NotImplementedError(
        "per-scan finding uniqueness cannot be downgraded safely: rows inserted "
        "under it may violate the legacy per-attempt and per-location rules"
    )
