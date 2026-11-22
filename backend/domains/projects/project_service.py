"""Projects domain helpers owned by the Projects service."""

from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from collections import namedtuple
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import HTTPException

from backend.shared.securehub.config import get_settings
from backend.shared.securehub.ai_client import provider_details as get_ai_provider_details
from backend.shared.securehub.database import connect
from backend.domains.projects.schemas import InviteIn
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import is_platform_admin as check_platform_admin
from backend.shared.securehub.security import membership as require_membership
from backend.shared.securehub.security import password_hash

db = connect

InvitedUser = namedtuple("InvitedUser", "id cognito_sub")


def auth_provider() -> str:
    """Return the configured authentication provider."""

    return get_settings().auth_provider


def actor(credential: str | None) -> Any:
    """Resolve a request credential using shared authentication policy."""

    settings = get_settings()
    return resolve_actor(
        credential,
        db,
        settings.auth_provider,
    )


def membership(
    project: str,
    credential: str | None,
    write: bool = False,
    owner: bool = False,
) -> tuple[Any, str]:
    """Require project membership and return the actor and role."""

    return require_membership(project, credential, db, actor, write, owner)


def is_platform_admin(user: Any) -> bool:
    """Check platform administration through the shared allowlist policy."""

    return check_platform_admin(user)


def require_platform_admin(credential: str | None) -> Any:
    """Resolve a credential and require platform administrator access."""

    user = actor(credential)
    if not is_platform_admin(user):
        raise HTTPException(403, "platform administrator permission is required")
    return user


LAST_OWNER_MESSAGE = "a project must keep at least one Owner"


def ensure_owner_remains(connection: Any, project: str, user_id: Any, new_role: str | None) -> None:
    """Reject a role change or removal (``new_role=None``) that leaves no Owner.

    The Owner rows are locked so two Owners demoting each other at the same
    time cannot both succeed.
    """

    if new_role == "OWNER":
        return
    owners = {
        str(row[0])
        for row in connection.execute(
            "select user_id from project_members where project_id=%s and role='OWNER' for update",
            (project,),
        ).fetchall()
    }
    if owners == {str(user_id)}:
        raise HTTPException(409, LAST_OWNER_MESSAGE)


def validate_repository_url(value: str) -> None:
    """Validate the local public GitHub repository contract."""

    from urllib.parse import urlparse

    parsed = urlparse(value)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in ("github.com", "www.github.com")
        or not parsed.path.endswith(".git")
    ):
        raise HTTPException(
            400,
            "local public-repository mode accepts only HTTPS github.com URLs ending in .git",
        )


def validate_branch_name(value: str) -> None:
    """Reject branch names outside the existing safe repository contract."""

    if not re.fullmatch(r"[A-Za-z0-9._/-]+", value):
        raise HTTPException(400, "invalid branch name")


GITHUB_API_TIMEOUT_SECONDS = 5.0
GITHUB_REPOSITORY_SLUG = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")


def github_repository_slug(clone_url: str) -> str:
    """Return the owner/repository path of a validated GitHub clone URL."""

    from urllib.parse import urlparse

    path = urlparse(clone_url).path.strip("/")
    slug = path[:-4] if path.endswith(".git") else path
    if not GITHUB_REPOSITORY_SLUG.fullmatch(slug):
        raise HTTPException(400, "repository URL must name a single GitHub repository")
    return slug


def github_default_branch(clone_url: str) -> str:
    """Read the default branch GitHub reports for a public repository.

    GitHub is the only authority for a repository's default branch: guessing
    `main` breaks every clone for repositories that still use `master`.
    """

    validate_repository_url(clone_url)
    slug = github_repository_slug(clone_url)
    try:
        response = httpx.get(
            f"https://api.github.com/repos/{slug}",
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": "SecureHub-Repository-Metadata/1.0",
            },
            timeout=GITHUB_API_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        branch = str(response.json().get("default_branch") or "").strip()
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404:
            raise HTTPException(404, "GitHub did not find a public repository at that URL") from error
        raise HTTPException(502, "GitHub could not report this repository's default branch") from error
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(502, "GitHub could not report this repository's default branch") from error
    if not branch:
        raise HTTPException(502, "GitHub could not report this repository's default branch")
    validate_branch_name(branch)
    return branch


def create_invitation(project: str, payload: InviteIn, user: Any) -> dict[str, Any]:
    """Create a project invitation and grant access when its identity is known."""

    provider = auth_provider()
    email = payload.email.strip().lower()
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    expires = datetime.now(timezone.utc) + timedelta(days=7)
    temporary_password = None
    with db() as connection:
        invitation_id = uuid.uuid4()
        invited = connection.execute(
            "select id,cognito_sub from users where lower(email)=lower(%s)",
            (email,),
        ).fetchone()
        if invited and str(invited[0]) == str(user[0]):
            raise HTTPException(400, "owners cannot change their own access by invitation")
        if not invited and provider == "database":
            temporary_password = secrets.token_urlsafe(12)
            user_id = uuid.uuid4()
            connection.execute(
                "insert into users(id,email,display_name,password_hash) values(%s,%s,%s,%s)",
                (
                    user_id,
                    email,
                    email.split("@")[0],
                    password_hash(temporary_password),
                ),
            )
            invited = (user_id, None)
        # A Cognito account that has never signed in stays pending: first sign-in
        # applies the invitation to the account Cognito resolves by subject, so
        # access never lands on an unlinked row that another identity could claim.
        granted = bool(invited) and (
            provider == "database"
            or (provider == "cognito" and bool(invited[1]))
        )
        accepted = datetime.now(timezone.utc) if granted else None
        if granted:
            ensure_owner_remains(connection, project, invited[0], payload.role)
        connection.execute(
            "insert into invitations(id,project_id,email,role,token_hash,invited_by,expires_at,accepted_at) "
            "values(%s,%s,%s,%s,%s,%s,%s,%s)",
            (invitation_id, project, email, payload.role, token_hash, user[0], expires, accepted),
        )
        if granted:
            connection.execute(
                "insert into project_members(project_id,user_id,role) values(%s,%s,%s) "
                "on conflict(project_id,user_id) do update set role=excluded.role",
                (project, invited[0], payload.role),
            )
            connection.execute(
                "insert into notification_preferences(project_id,user_id) values(%s,%s) "
                "on conflict do nothing",
                (project, invited[0]),
            )
    return {
        "id": invitation_id,
        "expiresAt": expires,
        "accepted": granted,
        "temporaryPassword": temporary_password,
        "acceptanceToken": None if granted or provider == "cognito" else token,
        "warning": (
            "Tell the invitee to register or sign in with this verified email. Project access is granted after their first Cognito sign-in. Invitations are not emailed yet."
            if provider == "cognito" and not granted
            else "Share a temporary password securely and require the user to change it outside this baseline."
            if temporary_password
            else None
        ),
    }
