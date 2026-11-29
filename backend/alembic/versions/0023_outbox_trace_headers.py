"""Store trace propagation headers beside each outbox event (#67).

The relay copies these headers onto the broker message so consumers continue
the producer's trace and correlation ID. They live in their own column so the
versioned event payloads and their idempotency digests stay unchanged.

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-23 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0023"
down_revision = '0022'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS trace_headers jsonb NOT NULL DEFAULT '{}'::jsonb;"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE outbox_events DROP COLUMN IF EXISTS trace_headers;")
