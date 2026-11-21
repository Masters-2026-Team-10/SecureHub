import hashlib
import os
import sys
from collections import namedtuple
from datetime import timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
AUTH_SERVICE = os.path.join(ROOT, "backend", "domains", "authentication")
sys.path.insert(0, SHARED)
sys.path.insert(0, AUTH_SERVICE)

from backend.domains.authentication import auth_service
from backend.domains.authentication.schemas import LoginIn, PasswordChangeIn


class FakeCursor:
    def __init__(self, row=None):
        self.row = row
        self.statements = []

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.row


class FakeConnection:
    def __init__(self, row=None):
        self.cursor = FakeCursor(row)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def execute(self, query, params=()):
        return self.cursor.execute(query, params)

    def fetchone(self):
        return self.cursor.fetchone()


def test_authentication_config_uses_configured_provider():
    with patch.dict(os.environ, {"AUTH_PROVIDER": "okta"}, clear=False):
        auth_service.get_settings.cache_clear()
        assert auth_service.authentication_config() == {
            "provider": "okta",
            "databaseLogin": False,
            "passwordChange": False,
            "oktaLogin": True,
        }


def test_current_user_delegates_to_shared_authentication_policy():
    user = ("user-id", "owner@example.com", "Owner")
    with patch.dict(
        os.environ,
        {"AUTH_PROVIDER": "database", "DEMO_AUTH_ENABLED": "false"},
        clear=False,
    ):
        auth_service.get_settings.cache_clear()
        with patch.object(auth_service, "resolve_actor", return_value=user) as resolver:
            assert auth_service.current_user("session-token") == user
    resolver.assert_called_once_with(
        "session-token",
        auth_service.connect,
        "database",
        False,
    )


def test_authenticate_user_rejects_non_database_provider():
    with patch.dict(os.environ, {"AUTH_PROVIDER": "okta"}, clear=False):
        auth_service.get_settings.cache_clear()
        with pytest.raises(HTTPException) as error:
            auth_service.authenticate_user(LoginIn(email="owner@example.com", password="password123"))
    assert error.value.status_code == 409
    assert "password login is disabled" in str(error.value.detail)


def test_authenticate_user_hashes_token_and_persists_session():
    row = namedtuple("Row", "id email display_name password_hash")(
        "user-id", "owner@example.com", "Owner", auth_service.password_hash("password123")
    )
    lookup = FakeConnection(row)
    insert = FakeConnection()
    connections = iter((lookup, insert))
    with patch.dict(os.environ, {"AUTH_PROVIDER": "database", "SESSION_HOURS": "12"}, clear=False):
        auth_service.get_settings.cache_clear()
        with patch.object(auth_service, "connect", side_effect=lambda: next(connections)):
            token, expires, user = auth_service.authenticate_user(
                LoginIn(email="owner@example.com", password="password123")
            )
    assert user == row
    assert token
    assert expires.tzinfo == timezone.utc
    statements = insert.cursor.statements
    assert statements[0][0].startswith("delete from auth_sessions")
    assert statements[1][0].startswith("insert into auth_sessions")
    assert statements[1][1][1] == hashlib.sha256(token.encode()).hexdigest()


def test_authenticate_user_rejects_invalid_credentials():
    Row = namedtuple("Row", "id email display_name password_hash")
    lookup = FakeConnection(Row("user-id", "owner@example.com", "Owner", "not-a-valid-hash"))
    with patch.dict(os.environ, {"AUTH_PROVIDER": "database"}, clear=False):
        auth_service.get_settings.cache_clear()
        with patch.object(auth_service, "connect", return_value=lookup):
            with pytest.raises(HTTPException) as error:
                auth_service.authenticate_user(
                    LoginIn(email="owner@example.com", password="wrongpass")
                )
    assert error.value.status_code == 401
    assert error.value.detail == "invalid email or password"


def test_revoke_session_deletes_hashed_credential():
    connection = FakeConnection()
    with patch.object(auth_service, "connect", return_value=connection):
        auth_service.revoke_session("raw-token")
    assert connection.cursor.statements == [
        (
            "delete from auth_sessions where token_hash=%s",
            (hashlib.sha256(b"raw-token").hexdigest(),),
        )
    ]


def test_initialize_local_passwords_does_nothing_in_production():
    with patch.dict(
        os.environ,
        {
            "AUTH_PROVIDER": "database",
            "SECUREHUB_ENV": "production",
            "LOCAL_DEMO_PASSWORD": "local-password",
        },
        clear=False,
    ):
        auth_service.get_settings.cache_clear()
        with patch.object(auth_service, "connect") as opened:
            auth_service.initialize_local_passwords()
    opened.assert_not_called()


def test_initialize_local_passwords_requires_configured_password():
    with patch.dict(
        os.environ,
        {"AUTH_PROVIDER": "database", "LOCAL_DEMO_PASSWORD": "generated-by-setup"},
        clear=False,
    ):
        auth_service.get_settings.cache_clear()
        with pytest.raises(RuntimeError, match="LOCAL_DEMO_PASSWORD"):
            auth_service.initialize_local_passwords()


USER = namedtuple("Row", "id email display_name")("user-id", "owner@example.com", "Owner")


def password_change(current="old-password", new="new-password"):
    return PasswordChangeIn(currentPassword=current, newPassword=new)


def change_with_stored_hash(stored_hash, payload):
    connection = FakeConnection(namedtuple("Row", "password_hash")(stored_hash))
    with patch.dict(os.environ, {"AUTH_PROVIDER": "database"}, clear=False):
        auth_service.get_settings.cache_clear()
        with patch.object(auth_service, "current_user", return_value=USER), patch.object(
            auth_service, "connect", return_value=connection
        ):
            auth_service.change_password("raw-token", payload)
    return connection.cursor.statements


def test_change_password_stores_new_hash_and_ends_other_sessions():
    statements = change_with_stored_hash(
        auth_service.password_hash("old-password"), password_change()
    )
    update, revoke = statements[1], statements[2]
    assert update[0].startswith("update users set password_hash")
    assert auth_service.password_valid("new-password", update[1][0])
    assert update[1][1] == "user-id"
    assert revoke == (
        "delete from auth_sessions where user_id=%s and token_hash<>%s",
        ("user-id", hashlib.sha256(b"raw-token").hexdigest()),
    )


def test_change_password_rejects_wrong_current_password_without_ending_session():
    with pytest.raises(HTTPException) as error:
        change_with_stored_hash(
            auth_service.password_hash("old-password"),
            password_change(current="not-the-password"),
        )
    assert error.value.status_code == 400
    assert error.value.detail == "Current password is incorrect."


def test_change_password_requires_a_different_password():
    with pytest.raises(HTTPException) as error:
        change_with_stored_hash(
            auth_service.password_hash("old-password"),
            password_change(new="old-password"),
        )
    assert error.value.status_code == 400


def test_change_password_rejects_non_database_provider():
    with patch.dict(os.environ, {"AUTH_PROVIDER": "okta"}, clear=False):
        auth_service.get_settings.cache_clear()
        with pytest.raises(HTTPException) as error:
            auth_service.change_password("raw-token", password_change())
    assert error.value.status_code == 409


def test_password_change_payload_uses_api_field_names():
    with pytest.raises(ValueError):
        PasswordChangeIn(currentPassword="short", newPassword="new-password")


def test_aws_cognito_jwt_is_verified_but_not_accepted_as_an_api_session():
    import base64
    import json
    import time
    from securehub import security

    # Exact Mersenne primes M521 and M607 for a fast, deterministic RSA keypair
    p = (1 << 521) - 1
    q = (1 << 607) - 1
    n = p * q
    e = 65537
    d = pow(e, -1, (p - 1) * (q - 1))
    k = (n.bit_length() + 7) // 8

    def b64u(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

    header_b64 = b64u(json.dumps({"alg": "RS256", "kid": "test-kid"}).encode())
    payload_b64 = b64u(
        json.dumps(
            {
                "iss": "https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_test_pool",
                "aud": "client-123",
                "token_use": "id",
                "email": "cognito.user@example.com",
                "name": "Cognito User",
                "exp": int(time.time()) + 3600,
            }
        ).encode()
    )
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    digest_info = security._SHA256_DER_PREFIX + hashlib.sha256(signing_input).digest()
    em = b"\x00\x01" + (b"\xff" * (k - len(digest_info) - 3)) + b"\x00" + digest_info
    sig_int = pow(int.from_bytes(em, "big"), d, n)
    token = f"{header_b64}.{payload_b64}.{b64u(sig_int.to_bytes(k, 'big'))}"

    jwk = {
        "kty": "RSA",
        "kid": "test-kid",
        "alg": "RS256",
        "n": b64u(n.to_bytes(k, "big")),
        "e": b64u(e.to_bytes(3, "big")),
    }
    with patch.dict(
        os.environ,
        {
            "COGNITO_USER_POOL_ID": "ap-southeast-2_test_pool",
            "COGNITO_USER_POOL_CLIENT_ID": "client-123",
            "SECUREHUB_ENV": "local",
        },
        clear=False,
    ), patch.object(security, "_fetch_cognito_jwks", return_value=[jwk]) as fetch_keys:
        claims = security.verify_cognito_token(token)
        with pytest.raises(HTTPException) as error:
            security.actor(token, lambda: FakeConnection(), "cognito", False)

    assert claims["email"] == "cognito.user@example.com"
    assert error.value.status_code == 401
    fetch_keys.assert_called_once_with(
        "https://cognito-idp.ap-southeast-2.amazonaws.com/ap-southeast-2_test_pool",
    )

