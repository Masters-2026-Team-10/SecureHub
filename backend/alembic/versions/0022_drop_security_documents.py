"""Drop security-document tables after the Knowledge Base removal (#37).

AI analysis no longer reads reference documents, so the snapshots
created by revisions 0006 and 0009 are dropped.

Revision ID: 0022
Revises: 0021
Create Date: 2026-11-21 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0022"
down_revision = '0021'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('DROP TABLE IF EXISTS security_documents;')
    op.execute('DROP TABLE IF EXISTS global_security_documents;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
