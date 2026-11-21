"""Apply Alembic migrations only to databases in a known migration state.

A fresh database is migrated to head. A database that already has the SecureHub
schema but no `alembic_version` table predates Alembic (it was built by the old
`psql` migration loop). Marking such a volume as current is a deliberate,
one-time operator decision, so this script never guesses: it stops with the
exact `alembic stamp head` command instead of replaying revisions whose DDL
assumes the objects already exist.
"""

from __future__ import annotations

import os
import sys

import psycopg
from alembic import command
from alembic.config import Config

ALEMBIC_VERSION_TABLE = "public.alembic_version"
SECUREHUB_SCHEMA_TABLE = "public.users"


def _database_url() -> str:
    """Return a psycopg connection URL from DATABASE_URL."""

    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        raise SystemExit("DATABASE_URL is required to run Alembic migrations")
    return database_url.replace("postgresql+psycopg://", "postgresql://", 1)


def _table_exists(connection: psycopg.Connection, table: str) -> bool:
    row = connection.execute("select to_regclass(%s)", (table,)).fetchone()
    return bool(row and row[0])


def main() -> int:
    """Run `alembic upgrade head`, refusing unstamped pre-Alembic databases."""

    with psycopg.connect(_database_url()) as connection:
        has_version_table = _table_exists(connection, ALEMBIC_VERSION_TABLE)
        has_securehub_schema = _table_exists(connection, SECUREHUB_SCHEMA_TABLE)

    if has_securehub_schema and not has_version_table:
        print(
            "error: this database has the SecureHub schema but no "
            "alembic_version table, so it was created before Alembic.",
            file=sys.stderr,
        )
        print(
            "error: stamp it once to record the current schema as head, then retry:",
            file=sys.stderr,
        )
        print("  cd backend && alembic stamp head", file=sys.stderr)
        return 1

    command.upgrade(Config("alembic.ini"), "head")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
