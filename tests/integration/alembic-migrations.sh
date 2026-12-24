#!/bin/sh
# Integration test: apply every Alembic migration to an empty PostgreSQL and
# check that the database ends at the latest revision with nothing pending.
# Run by CI Stage 3 against its PostgreSQL service; locally against any empty
# database.
# Usage: DATABASE_URL=postgresql+psycopg://user:pass@host/db tests/integration/alembic-migrations.sh
set -eu
: "${DATABASE_URL:?Set DATABASE_URL to an empty PostgreSQL database}"
cd "$(dirname "$0")/../../backend"

alembic upgrade head
alembic current
alembic heads
# `alembic current` prints "(head)" only when the database is at the latest
# revision. A non-head database prints the current revision without that
# marker, which means a revision is still pending.
if ! alembic current | grep -q "(head)"; then
  echo "Database is not at head; a revision is still pending." >&2
  exit 1
fi
echo "Migrations: database at head"
