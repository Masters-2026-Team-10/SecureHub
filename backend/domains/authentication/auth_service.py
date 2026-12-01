"""Authentication domain helpers owned by the authentication service."""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException

from backend.shared.securehub.config import get_settings
from backend.shared.securehub.database import connect
from backend.domains.authentication.schemas import CognitoSessionIn, LoginIn, PasswordChangeIn
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import csrf_token_for_session, password_hash, password_valid
from backend.shared.securehub.security import verify_cognito_token


def auth_provider() -> str:
    """Return the configured authentication provider for this process."""

    return get_settings().auth_provider


def authentication_config() -> dict[str, object]:
    """Return the stable public authentication configuration payload."""

    provider = auth_provider()
    return {
        "provider": provider,
        "databaseLogin": provider == "database",
        "passwordChange": provider == "database",
        "oktaLogin": provider == "okta",
    }


def create_csrf_token(credential: str) -> str:
    """Derive a versioned CSRF proof from the high-entropy session credential."""

    return hmac.new(
        credential.encode("utf-8"),
        b"securehub:csrf:v1",
        hashlib.sha256,
    ).hexdigest()


def csrf_proof_valid(credential: str, proof: str | None) -> bool:
    """Validate a bounded CSRF header in constant time."""

    if not proof or len(proof) != 64:
        return False
    # Reject non-ASCII proofs before reaching hmac.compare_digest; valid
    # hexadecimal proofs (64 hex characters) are still accepted.
    try:
        proof.encode("ascii")
    except UnicodeEncodeError:
        return False
    # Ensure the proof is valid hexadecimal.
    try:
        int(proof, 16)
    except ValueError:
        return False
    return hmac.compare_digest(create_csrf_token(credential), proof)


def current_user(credential: str | None) -> Any:
    """Resolve a request credential using the shared authentication policy."""

    settings = get_settings()
    return resolve_actor(
        credential,
        connect,
        settings.auth_provider,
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

    token, expires = create_session(row[0])
    return token, expires, row


def create_session(user_id: Any) -> tuple[str, datetime]:
    """Persist a hashed SecureHub session and return its raw cookie value."""

    token = secrets.token_urlsafe(48)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    session_hours = int(os.getenv("SESSION_HOURS", "12"))
    expires = datetime.now(timezone.utc) + timedelta(hours=session_hours)
    with connect() as connection:
        connection.execute("delete from auth_sessions where expires_at<=now()")
        connection.execute(
            "insert into auth_sessions(user_id,token_hash,expires_at) values(%s,%s,%s)",
            (user_id, token_hash, expires),
        )
    return token, expires


def verify_cognito_id_token(id_token: str) -> dict[str, Any]:
    """Verify the Cognito ID token before creating a SecureHub session."""

    pool_id = os.getenv("COGNITO_USER_POOL_ID", "").strip()
    client_id = os.getenv("COGNITO_USER_POOL_CLIENT_ID", "").strip()
    if not pool_id or "_" not in pool_id or not client_id:
        raise HTTPException(503, "Cognito sign-in is not configured.")

    claims = verify_cognito_token(id_token)
    if claims.get("token_use") != "id" or claims.get("aud") != client_id:
        raise HTTPException(401, "invalid Cognito token")
    email = str(claims.get("email") or "").strip().lower()
    email_verified = str(claims.get("email_verified", "")).lower() == "true"
    if not claims.get("sub") or not email or not email_verified:
        raise HTTPException(403, "Cognito account email is not verified")
    return claims


def cognito_user(claims: dict[str, Any]) -> Any:
    """Link a verified Cognito identity and apply its pending project invites."""

    sub = str(claims["sub"])
    email = str(claims["email"]).strip().lower()
    display_name = str(
        claims.get("name") or claims.get("given_name") or email.split("@", 1)[0]
    ).strip()[:200]
    with connect() as connection:
        row = connection.execute(
            "select id,email,display_name,cognito_sub from users where cognito_sub=%s",
            (sub,),
        ).fetchone()
        if row:
            user = row[:3]
        else:
            row = connection.execute(
                "select id,email,display_name,cognito_sub from users "
                "where lower(email)=lower(%s)",
                (email,),
            ).fetchone()
            if row and row[3] and row[3] != sub:
                raise HTTPException(
                    409, "This email is linked to a different Cognito account."
                )
            if row:
                connection.execute(
                    "update users set cognito_sub=%s where id=%s",
                    (sub, row[0]),
                )
                user = row[:3]
            else:
                user = connection.execute(
                    "insert into users(email,display_name,cognito_sub) "
                    "values(%s,%s,%s) returning id,email,display_name",
                    (email, display_name, sub),
                ).fetchone()

        # An invitation never changes its own inviter's access, e.g. an Owner who
        # invited their new Cognito email before users.email caught up. Nor does
        # it demote a project's last Owner; sign-in keeps the higher role instead
        # of failing.
        connection.execute(
            "insert into project_members(project_id,user_id,role) "
            "select distinct on (project_id) project_id,%s,role from invitations "
            "where lower(email)=lower(%s) and accepted_at is null and expires_at>now() "
            "and invited_by<>%s "
            "order by project_id,created_at desc "
            "on conflict(project_id,user_id) do update set role=excluded.role "
            "where excluded.role='OWNER' or project_members.role<>'OWNER' "
            "or exists(select 1 from project_members o where o.project_id=excluded.project_id "
            "and o.role='OWNER' and o.user_id<>excluded.user_id)",
            (user[0], email, user[0]),
        )
        connection.execute(
            "insert into notification_preferences(project_id,user_id) "
            "select distinct project_id,%s from invitations "
            "where lower(email)=lower(%s) and accepted_at is null and expires_at>now() "
            "and invited_by<>%s "
            "on conflict do nothing",
            (user[0], email, user[0]),
        )
        connection.execute(
            "update invitations set accepted_at=now() "
            "where lower(email)=lower(%s) and accepted_at is null and expires_at>now()",
            (email,),
        )
    return user


def cognito_session(payload: CognitoSessionIn) -> tuple[str, datetime, Any]:
    """Exchange a verified Cognito ID token for a server-side session."""

    if auth_provider() != "cognito":
        raise HTTPException(
            409,
            f"Cognito sign-in is unavailable with provider {auth_provider()}.",
        )
    user = cognito_user(verify_cognito_id_token(payload.id_token))
    token, expires = create_session(user[0])
    return token, expires, user


def change_password(credential: str | None, payload: PasswordChangeIn) -> None:
    """Replace the signed-in user's password and end their other sessions."""

    if auth_provider() != "database":
        raise HTTPException(
            409,
            f"password change is not available; configured provider is {auth_provider()}",
        )
    user = current_user(credential)
    if payload.new_password == payload.current_password:
        raise HTTPException(400, "The new password must be different from the current password.")
    with connect() as connection:
        row = connection.execute(
            "select password_hash from users where id=%s",
            (user[0],),
        ).fetchone()
        # 400, not 401: a mistyped current password must not end the session.
        if not row or not row[0] or not password_valid(payload.current_password, row[0]):
            raise HTTPException(400, "Current password is incorrect.")
        connection.execute(
            "update users set password_hash=%s where id=%s",
            (password_hash(payload.new_password), user[0]),
        )
        connection.execute(
            "delete from auth_sessions where user_id=%s and token_hash<>%s",
            (user[0], hashlib.sha256(str(credential).encode()).hexdigest()),
        )


def csrf_token(credential: str | None) -> str:
    """Return the CSRF proof bound to the caller's live session."""

    if not credential:
        raise HTTPException(401, "authentication required")
    current_user(credential)
    return csrf_token_for_session(credential)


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
    # Only local development serves plain HTTP; every hosted environment
    # (production, preprod, staging) must keep the session cookie HTTPS-only.
    secure = os.getenv("SECUREHUB_ENV", "local").strip().lower() != "local"
    return secure, session_hours * 3600
