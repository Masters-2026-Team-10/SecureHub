"""wrap -- A global reference supersedes identical project references.
DELETE FROM security_documents p
USING global_security_documents g
WHERE p.content_sha256 = g.content_sha256
   OR lower(trim(trailing '/' from p.url)) = lower(trim(trailing '/' from g.url));

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0013"
down_revision = '0012'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("-- A global reference supersedes identical project references.\nDELETE FROM security_documents p\nUSING global_security_documents g\nWHERE p.content_sha256 = g.content_sha256\n   OR lower(trim(trailing '/' from p.url)) = lower(trim(trailing '/' from g.url));")


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
