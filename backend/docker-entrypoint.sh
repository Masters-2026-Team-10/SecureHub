#!/bin/sh
set -eu

echo "Running database migrations..."
cd /app/backend && python -m alembic -c alembic.ini upgrade head

if [ "${MIGRATE_ONLY:-}" = "true" ]; then
    echo "Migrations complete. Exiting (MIGRATE_ONLY=true)."
    exit 0
fi

echo "Starting server..."
cd /app && exec python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000