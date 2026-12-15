import importlib.util
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    ROOT / "backend" / "alembic" / "versions" / "0026_finding_per_scan_uniqueness.py"
)
SPEC = importlib.util.spec_from_file_location(
    "finding_per_scan_uniqueness_migration", MIGRATION_PATH
)
assert SPEC is not None and SPEC.loader is not None
MIGRATION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MIGRATION)


def test_per_scan_uniqueness_migration_replaces_legacy_rules():
    with patch.object(MIGRATION.op, "execute") as execute:
        MIGRATION.upgrade()

    assert MIGRATION.revision == "0026"
    assert MIGRATION.down_revision == "0025"
    statements = [str(call.args[0]) for call in execute.call_args_list]

    # Fail loudly first if rows already violate the per-scan rule.
    assert "GROUP BY project_id, scan_id, fingerprint" in statements[0]
    assert "RAISE EXCEPTION" in statements[0]
    # Legacy UNIQUE(scan_id, scanner, rule_id, location) from 0001 is dropped.
    assert "UNIQUE (scan_id, scanner, rule_id, location)" in statements[1]
    assert "DROP CONSTRAINT" in statements[1]
    # Per-attempt unique index from 0018 is replaced by the per-scan rule.
    assert statements[2] == "DROP INDEX IF EXISTS findings_attempt_fingerprint_uq;"
    assert "CREATE UNIQUE INDEX IF NOT EXISTS findings_project_scan_fingerprint_uq" in statements[3]
    assert "ON findings(project_id, scan_id, fingerprint)" in statements[3]
