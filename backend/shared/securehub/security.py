"""Authentication, authorization, and audit policies."""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import os
import secrets
import time
from collections.abc import Callable
from typing import Any

import httpx
from fastapi import HTTPException


DatabaseFactory = Callable[[], Any]

_SHA256_DER_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")
_JWKS_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}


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


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _verify_rs256(signing_input: bytes, signature: bytes, jwk: dict[str, Any]) -> bool:
    """Verify an RSASSA-PKCS1-v1_5 SHA-256 JWT signature against an RSA JWK."""

    try:
        if jwk.get("kty") != "RSA":
            return False
        n = int.from_bytes(_b64url_decode(str(jwk["n"])), "big")
        e = int.from_bytes(_b64url_decode(str(jwk["e"])), "big")
        k = (n.bit_length() + 7) // 8
        if len(signature) != k:
            return False
        s = int.from_bytes(signature, "big")
        if s <= 0 or s >= n:
            return False
        em = pow(s, e, n).to_bytes(k, "big")
        digest_info = _SHA256_DER_PREFIX + hashlib.sha256(signing_input).digest()
        ps_len = k - len(digest_info) - 3
        if ps_len < 8:
            return False
        expected = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + digest_info
        return secrets.compare_digest(em, expected)
    except (KeyError, ValueError, TypeError, binascii.Error):
        return False


def _fetch_cognito_jwks(issuer: str, force_refresh: bool = False) -> list[dict[str, Any]]:
    now = time.time()
    cached = _JWKS_CACHE.get(issuer)
    if cached and not force_refresh and (now - cached[0]) < 3600:
        return cached[1]
    try:
        response = httpx.get(f"{issuer}/.well-known/jwks.json", timeout=5.0)
        response.raise_for_status()
        keys = response.json().get("keys")
        if not isinstance(keys, list):
            raise ValueError("invalid jwks payload")
        _JWKS_CACHE[issuer] = (now, keys)
        return keys
    except Exception as exc:
        if cached:
            return cached[1]
        raise HTTPException(401, "unable to verify authentication token") from exc


def verify_cognito_token(token: str) -> dict[str, Any]:
    """Validate a Cognito RS256 JWT and return its verified claims."""

    pool_id = (os.getenv("COGNITO_USER_POOL_ID") or os.getenv("VITE_COGNITO_USER_POOL_ID") or "").strip()
    client_id = (os.getenv("COGNITO_USER_POOL_CLIENT_ID") or os.getenv("VITE_COGNITO_USER_POOL_CLIENT_ID") or "").strip()
    if not pool_id or "_" not in pool_id:
        raise HTTPException(401, "cognito authentication is not configured")

    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(401, "invalid or expired session")
    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64))
        payload = json.loads(_b64url_decode(payload_b64))
        signature = _b64url_decode(sig_b64)
    except Exception as exc:
        raise HTTPException(401, "invalid or expired session") from exc

    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise HTTPException(401, "invalid or expired session")
    if header.get("alg") != "RS256" or not header.get("kid"):
        raise HTTPException(401, "invalid or expired session")

    region = pool_id.split("_", 1)[0]
    expected_issuer = f"https://cognito-idp.{region}.amazonaws.com/{pool_id}"
    if payload.get("iss") != expected_issuer:
        raise HTTPException(401, "invalid or expired session")

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= time.time():
        raise HTTPException(401, "invalid or expired session")

    token_use = payload.get("token_use")
    if token_use not in ("id", "access"):
        raise HTTPException(401, "invalid or expired session")
    if client_id:
        audience = payload.get("aud") if token_use == "id" else payload.get("client_id")
        if audience != client_id:
            raise HTTPException(401, "invalid or expired session")

    kid = header["kid"]
    keys = _fetch_cognito_jwks(expected_issuer)
    jwk = next((item for item in keys if item.get("kid") == kid), None)
    if not jwk:
        keys = _fetch_cognito_jwks(expected_issuer, force_refresh=True)
        jwk = next((item for item in keys if item.get("kid") == kid), None)
    if not jwk or not _verify_rs256(f"{header_b64}.{payload_b64}".encode("ascii"), signature, jwk):
        raise HTTPException(401, "invalid or expired session")

    return payload


def _resolve_cognito_actor(credential: str, db_factory: DatabaseFactory) -> Any:
    claims = verify_cognito_token(credential)
    email = str(claims.get("email") or claims.get("cognito:username") or claims.get("username") or "").strip().lower()
    if not email:
        raise HTTPException(401, "invalid or expired session")
    display_name = str(claims.get("name") or claims.get("given_name") or email.split("@", 1)[0] or "User").strip()
    with db_factory() as connection:
        row = connection.execute(
            "select id,email,display_name from users where lower(email)=lower(%s)",
            (email,),
        ).fetchone()
        if not row:
            row = connection.execute(
                "insert into users(email,display_name) values(%s,%s) "
                "on conflict(email) do update set display_name=coalesce(nullif(users.display_name,''),excluded.display_name) "
                "returning id,email,display_name",
                (email, display_name),
            ).fetchone()
        has_projects = connection.execute(
            "select 1 from project_members where user_id=%s limit 1",
            (row[0],),
        ).fetchone()
        if not has_projects:
            connection.execute(
                "insert into project_members(project_id,user_id,role) "
                "select id,%s,'OWNER' from projects where id='00000000-0000-0000-0000-000000000001' "
                "on conflict do nothing",
                (row[0],),
            )
    return row


def actor(credential: str | None, db_factory: DatabaseFactory, auth_provider: str, demo_enabled: bool) -> Any:
    """Resolve a session credential to a user, enforcing authentication."""

    if not credential:
        raise HTTPException(401, "authentication required")
    cognito_pool = (os.getenv("COGNITO_USER_POOL_ID") or os.getenv("VITE_COGNITO_USER_POOL_ID") or "").strip()
    if auth_provider == "cognito" or (cognito_pool and credential.count(".") == 2):
        return _resolve_cognito_actor(credential, db_factory)
    if auth_provider == "database":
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
