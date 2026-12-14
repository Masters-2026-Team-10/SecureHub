import importlib.util
from pathlib import Path
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    ROOT / "backend" / "alembic" / "versions" / "0024_canonical_repository_names.py"
)
SPEC = importlib.util.spec_from_file_location(
    "canonical_repository_names_migration", MIGRATION_PATH
)
assert SPEC is not None and SPEC.loader is not None
MIGRATION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MIGRATION)

MERGE_MIGRATION_PATH = (
    ROOT / "backend" / "alembic" / "versions" / "0025_scan_profile_branch.py"
)
MERGE_SPEC = importlib.util.spec_from_file_location(
    "scan_profile_branch_migration", MERGE_MIGRATION_PATH
)
assert MERGE_SPEC is not None and MERGE_SPEC.loader is not None
MERGE_MIGRATION = importlib.util.module_from_spec(MERGE_SPEC)
MERGE_SPEC.loader.exec_module(MERGE_MIGRATION)


DEFAULT_ROWS = [
    ("repo-1", "https://github.com/acme/payments.git"),
    ("repo-2", "https://www.github.com/contoso/portal.git"),
]


class FakeResult:
    def __init__(self, rows):
        self.rows = rows

    def fetchall(self):
        return self.rows


class FakeConnection:
    def __init__(self, rows=None):
        self.updates = None
        self.rows = DEFAULT_ROWS if rows is None else rows

    def execute(self, statement, parameters=None):
        if str(statement) == "select id, clone_url from repositories":
            return FakeResult(self.rows)
        assert str(statement) == "update repositories set name=:name where id=:id"
        self.updates = parameters


@pytest.mark.parametrize(
    ("clone_url", "expected"),
    [
        ("https://github.com/acme/payments.git", "acme/payments"),
        ("https://www.github.com/acme/payments.git", "acme/payments"),
        ("https://github.com/acme/payments", "acme/payments"),
    ],
)
def test_repository_name_from_clone_url(clone_url, expected):
    assert MIGRATION.repository_name_from_clone_url(clone_url) == expected


@pytest.mark.parametrize(
    "clone_url",
    [
        "https://gitlab.com/acme/payments.git",
        "git@github.com:acme/payments.git",
        "https://github.com/acme/payments/monorepo.git",
    ],
)
def test_repository_name_migration_rejects_unsupported_urls(clone_url):
    with pytest.raises(ValueError):
        MIGRATION.repository_name_from_clone_url(clone_url)


def test_repository_name_migration_updates_existing_rows():
    connection = FakeConnection()
    with patch.object(MIGRATION.op, "get_bind", return_value=connection):
        MIGRATION.upgrade()

    assert connection.updates == [
        {"id": "repo-1", "name": "acme/payments"},
        {"id": "repo-2", "name": "contoso/portal"},
    ]


def test_repository_name_migration_skips_legacy_clone_urls():
    # A row stored before the GitHub HTTPS contract (an SSH URL here) must not
    # abort the migration: it keeps its stored name instead.
    connection = FakeConnection(
        rows=[
            ("repo-1", "https://github.com/acme/payments.git"),
            ("repo-legacy", "git@github.com:acme/payments.git"),
            ("repo-2", "https://www.github.com/contoso/portal.git"),
        ]
    )
    with patch.object(MIGRATION.op, "get_bind", return_value=connection):
        MIGRATION.upgrade()

    assert connection.updates == [
        {"id": "repo-1", "name": "acme/payments"},
        {"id": "repo-2", "name": "contoso/portal"},
    ]


def test_merge_migration_skips_legacy_clone_urls():
    connection = FakeConnection(
        rows=[
            ("repo-legacy", "git@github.com:acme/payments.git"),
            ("repo-1", "https://github.com/acme/payments.git"),
        ]
    )
    with (
        patch.object(MERGE_MIGRATION.op, "get_bind", return_value=connection),
        patch.object(MERGE_MIGRATION.op, "execute"),
    ):
        MERGE_MIGRATION.upgrade()

    assert connection.updates == [{"id": "repo-1", "name": "acme/payments"}]


def test_merge_migration_repairs_both_revision_0024_histories():
    connection = FakeConnection()
    with (
        patch.object(MERGE_MIGRATION.op, "get_bind", return_value=connection),
        patch.object(MERGE_MIGRATION.op, "execute") as execute,
    ):
        MERGE_MIGRATION.upgrade()

    assert MERGE_MIGRATION.revision == "0025"
    assert MERGE_MIGRATION.down_revision == "0024"
    assert [str(call.args[0]) for call in execute.call_args_list] == [
        "ALTER TABLE scan_profiles ADD COLUMN IF NOT EXISTS branch text",
        "UPDATE scan_profiles p SET branch = r.default_branch "
        "FROM repositories r WHERE r.id = p.repository_id AND p.branch IS NULL",
        "DROP INDEX IF EXISTS scan_profiles_repo_unique",
    ]
    assert connection.updates == [
        {"id": "repo-1", "name": "acme/payments"},
        {"id": "repo-2", "name": "contoso/portal"},
    ]
