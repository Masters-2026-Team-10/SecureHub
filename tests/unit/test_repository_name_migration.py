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


class FakeResult:
    def fetchall(self):
        return [
            ("repo-1", "https://github.com/acme/payments.git"),
            ("repo-2", "https://www.github.com/contoso/portal.git"),
        ]


class FakeConnection:
    def __init__(self):
        self.updates = None

    def execute(self, statement, parameters=None):
        if str(statement) == "select id, clone_url from repositories":
            return FakeResult()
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
