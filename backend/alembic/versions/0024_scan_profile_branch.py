"""Store the branch independently on each repository scan profile.

Revision ID: 0024
Revises: 0023
"""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE scan_profiles ADD COLUMN branch text")
    op.execute(
        "UPDATE scan_profiles p SET branch = r.default_branch "
        "FROM repositories r WHERE r.id = p.repository_id"
    )
    op.execute("DROP INDEX scan_profiles_repo_unique")


def downgrade() -> None:
    raise NotImplementedError("multiple configurations per repository cannot be downgraded")
