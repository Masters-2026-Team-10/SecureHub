"""Reconcile parallel migrations for profile branches and repository names.

Both features were originally authored as revision 0024 on separate branches.
Some databases may therefore already record either change as 0024. This
revision idempotently applies both effects so every such database converges.
"""

import re
from urllib.parse import urlsplit

import sqlalchemy as sa
from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

_GITHUB_REPOSITORY = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")


def repository_name_from_clone_url(clone_url: str) -> str:
    """Return the owner/repository path from a supported GitHub HTTPS URL."""

    parsed = urlsplit(clone_url)
    if parsed.scheme != "https" or parsed.hostname not in {
        "github.com",
        "www.github.com",
    }:
        raise ValueError("repository URL is outside the GitHub HTTPS contract")

    path = parsed.path.strip("/")
    if path.endswith(".git"):
        path = path[:-4]
    if not _GITHUB_REPOSITORY.fullmatch(path):
        raise ValueError("repository URL must name one GitHub repository")
    return path


def upgrade() -> None:
    op.execute("ALTER TABLE scan_profiles ADD COLUMN IF NOT EXISTS branch text")
    op.execute(
        "UPDATE scan_profiles p SET branch = r.default_branch "
        "FROM repositories r WHERE r.id = p.repository_id AND p.branch IS NULL"
    )
    op.execute("DROP INDEX IF EXISTS scan_profiles_repo_unique")

    connection = op.get_bind()
    repositories = connection.execute(
        sa.text("select id, clone_url from repositories")
    ).fetchall()
    # Best-effort backfill: a row outside the GitHub HTTPS contract (an SSH URL
    # or another host) keeps its stored name and is renamed on its next write.
    # Historical data must never fail the migration and block a deploy.
    updates = []
    for repository_id, clone_url in repositories:
        try:
            name = repository_name_from_clone_url(clone_url)
        except ValueError:
            print(
                f"0025: keeping the stored name of repository {repository_id}: "
                "clone_url is not a GitHub HTTPS URL"
            )
            continue
        updates.append({"id": repository_id, "name": name})
    if updates:
        connection.execute(
            sa.text("update repositories set name=:name where id=:id"), updates
        )


def downgrade() -> None:
    raise NotImplementedError(
        "profile branches and canonical repository names cannot be downgraded"
    )
