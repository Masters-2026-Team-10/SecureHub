import hashlib
import os
import sys
from datetime import timezone
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
AUTH_SERVICE = os.path.join(ROOT, "backend", "services", "authentication")
sys.path.insert(0, SHARED)
sys.path.insert(0, AUTH_SERVICE)

import auth_service
from securehub.models import LoginIn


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
    row = ("user-id", "owner@example.com", "Owner", auth_service.password_hash("password123"))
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
    lookup = FakeConnection(("user-id", "owner@example.com", "Owner", "not-a-valid-hash"))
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


def test_initialize_local_passwords_requires_configured_password():
    with patch.dict(
        os.environ,
        {"AUTH_PROVIDER": "database", "LOCAL_DEMO_PASSWORD": "generated-by-setup"},
        clear=False,
    ):
        auth_service.get_settings.cache_clear()
        with pytest.raises(RuntimeError, match="LOCAL_DEMO_PASSWORD"):
            auth_service.initialize_local_passwords()
