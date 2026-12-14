"""Derive repository display names from GitHub clone URLs."""

import re
from urllib.parse import urlsplit

import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

_GITHUB_REPOSITORY = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")


def repository_name_from_clone_url(clone_url: str) -> str:
    """Return the GitHub owner/repository path from a stored clone URL."""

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
                f"0024: keeping the stored name of repository {repository_id}: "
                "clone_url is not a GitHub HTTPS URL"
            )
            continue
        updates.append({"id": repository_id, "name": name})
    if updates:
        connection.execute(
            sa.text("update repositories set name=:name where id=:id"), updates
        )


def downgrade() -> None:
    raise NotImplementedError("downgrade not supported")
