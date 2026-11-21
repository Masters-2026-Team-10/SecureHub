"""wrap -- Link verified Cognito identities to local users without storing provider tokens.
ALTER TABLE users ADD COLUMN IF NOT EXISTS cognito_sub text;
CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_uq
  ON users(cognito_sub)
  WHERE cognito_sub IS NOT NULL;

Revision ID: 0020
Revises: 0018
Create Date: 2026-11-11 00:00:00.000000

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = "0020"
down_revision = '0018'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute('-- Link verified Cognito identities to local users without storing provider tokens.\nALTER TABLE users ADD COLUMN IF NOT EXISTS cognito_sub text;')
    op.execute('CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_uq\n  ON users(cognito_sub)\n  WHERE cognito_sub IS NOT NULL;')


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
