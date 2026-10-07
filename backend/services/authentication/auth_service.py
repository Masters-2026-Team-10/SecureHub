"""Authentication domain helpers owned by the authentication service."""

from __future__ import annotations

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException

from securehub.config import get_settings
from securehub.database import connect
from securehub.models import LoginIn
from securehub.security import actor as resolve_actor
from securehub.security import password_hash, password_valid


def auth_provider() -> str:
    """Return the configured authentication provider for this process."""

    return get_settings().auth_provider


def authentication_config() -> dict[str, object]:
    """Return the stable public authentication configuration payload."""

    provider = auth_provider()
    return {
        "provider": provider,
        "databaseLogin": provider == "database",
        "oktaLogin": provider == "okta",
    }


def current_user(credential: str | None) -> Any:
    """Resolve a request credential using the shared authentication policy."""

    settings = get_settings()
    return resolve_actor(
        credential,
        connect,
        settings.auth_provider,
        settings.demo_auth_enabled,
    )


def initialize_local_passwords() -> None:
    """Initialize seeded local accounts without replacing existing passwords."""

    if auth_provider() != "database":
        return
    password = os.getenv("LOCAL_DEMO_PASSWORD")
    if not password or password == "generated-by-setup":
        raise RuntimeError("LOCAL_DEMO_PASSWORD must be configured for database authentication")
    encoded = password_hash(password)
    with connect() as connection:
        connection.execute(
            "update users set password_hash=%s "
            "where email in ('owner@demo.local','editor@demo.local','viewer@demo.local') "
            "and password_hash is null",
            (encoded,),
        )


def authenticate_user(payload: LoginIn) -> tuple[str, datetime, Any]:
    """Validate credentials and create a hashed database session."""

    if auth_provider() != "database":
        raise HTTPException(
            409,
            f"password login is disabled; configured provider is {auth_provider()}",
        )
    with connect() as connection:
        row = connection.execute(
            "select id,email,display_name,password_hash from users "
            "where lower(email)=lower(%s)",
            (payload.email.strip(),),
        ).fetchone()
    if not row or not row[3] or not password_valid(payload.password, row[3]):
        raise HTTPException(401, "invalid email or password")

    token = secrets.token_urlsafe(48)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    session_hours = int(os.getenv("SESSION_HOURS", "12"))
    expires = datetime.now(timezone.utc) + timedelta(hours=session_hours)
    with connect() as connection:
        connection.execute("delete from auth_sessions where expires_at<=now()")
        connection.execute(
            "insert into auth_sessions(user_id,token_hash,expires_at) values(%s,%s,%s)",
            (row[0], token_hash, expires),
        )
    return token, expires, row


def revoke_session(credential: str | None) -> None:
    """Revoke a database session represented by a raw credential."""

    if credential:
        token_hash = hashlib.sha256(credential.encode()).hexdigest()
        with connect() as connection:
            connection.execute(
                "delete from auth_sessions where token_hash=%s",
                (token_hash,),
            )


def session_cookie_options() -> tuple[bool, int]:
    """Return cookie security and lifetime settings for the active process."""

    session_hours = int(os.getenv("SESSION_HOURS", "12"))
    secure = os.getenv("SECUREHUB_ENV", "local").lower() == "production"
    return secure, session_hours * 3600
