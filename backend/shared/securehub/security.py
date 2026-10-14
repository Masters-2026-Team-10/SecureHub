"""Authentication, authorization, and audit policies."""

from __future__ import annotations

import base64
import binascii
import hashlib
import os
import secrets
from collections.abc import Callable
from typing import Any

from fastapi import HTTPException


DatabaseFactory = Callable[[], Any]


def password_hash(password: str, salt: bytes | None = None) -> str:
    """Hash a password with the versioned PBKDF2 format used by SecureHub."""

    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600000)
    return "pbkdf2_sha256$600000$" + base64.urlsafe_b64encode(salt).decode() + "$" + base64.urlsafe_b64encode(digest).decode()


def password_valid(password: str, encoded: str) -> bool:
    """Validate a stored password hash without exposing parsing errors."""

    try:
        kind, rounds, salt, wanted = encoded.split("$")
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.urlsafe_b64decode(salt), int(rounds))
        return kind == "pbkdf2_sha256" and secrets.compare_digest(base64.urlsafe_b64encode(actual).decode(), wanted)
    except (TypeError, ValueError, IndexError, binascii.Error):
        return False


def actor(credential: str | None, db_factory: DatabaseFactory, auth_provider: str, demo_enabled: bool) -> Any:
    """Resolve a session credential to a user, enforcing authentication."""

    if not credential:
        raise HTTPException(401, "authentication required")
    # Cognito sign-in exchanges a verified ID token for the same database session.
    if auth_provider in {"database", "cognito"}:
        token_hash = hashlib.sha256(credential.encode()).hexdigest()
        with db_factory() as connection:
            row = connection.execute(
                "select u.id,u.email,u.display_name from auth_sessions s join users u on u.id=s.user_id where s.token_hash=%s and s.expires_at>now()",
                (token_hash,),
            ).fetchone()
            if row:
                connection.execute("update auth_sessions set last_seen_at=now() where token_hash=%s", (token_hash,))
        if not row:
            raise HTTPException(401, "invalid or expired session")
        return row
    if auth_provider == "demo" and demo_enabled:
        with db_factory() as connection:
            row = connection.execute("select id,email,display_name from users where email=%s", (credential,)).fetchone()
        if row:
            return row
    raise HTTPException(401, f"{auth_provider} authentication is not configured")


def membership(project: str, credential: str | None, db_factory: DatabaseFactory, actor_fn: Callable[..., Any], write: bool = False, owner: bool = False) -> tuple[Any, str]:
    """Require project membership and return the actor and role."""

    user = actor_fn(credential)
    with db_factory() as connection:
        row = connection.execute("select role from project_members where project_id=%s and user_id=%s", (project, user[0])).fetchone()
    if not row or (write and row[0] == "VIEWER") or (owner and row[0] != "OWNER"):
        raise HTTPException(403, "current project membership does not permit this action")
    return user, row[0]


def is_platform_admin(user: Any) -> bool:
    """Check platform administration from an allowlist, never from client input."""

    default = "owner@demo.local" if os.getenv("SECUREHUB_ENV", "local") == "local" else ""
    allowed = {value.strip().lower() for value in os.getenv("PLATFORM_ADMIN_EMAILS", default).split(",") if value.strip()}
    return user[1].lower() in allowed
