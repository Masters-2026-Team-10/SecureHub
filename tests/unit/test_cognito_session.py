import os
import sys
import importlib.util
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import HTTPException, Response

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "shared"))
sys.path.insert(0, str(ROOT / "backend" / "services" / "authentication"))

import auth_service
from securehub.models import CognitoSessionIn
from securehub.security import actor

routes_spec = importlib.util.spec_from_file_location(
    "authentication_routes_cognito_test",
    ROOT / "backend" / "services" / "authentication" / "routes.py",
)
authentication_routes = importlib.util.module_from_spec(routes_spec)
routes_spec.loader.exec_module(authentication_routes)


POOL = "ap-southeast-2_TestPool"
CLIENT = "test-client-id"
CLAIMS = {
    "sub": "cognito-sub-123",
    "email": "dev@example.com",
    "email_verified": True,
    "name": "Dev User",
    "token_use": "id",
    "aud": CLIENT,
}
USER = ("user-1", "dev@example.com", "Dev User")


class QueuedConnection:
    def __init__(self, rows):
        self.rows = list(rows)
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None


def cognito_env():
    return {
        "COGNITO_USER_POOL_ID": POOL,
        "COGNITO_USER_POOL_CLIENT_ID": CLIENT,
        "VITE_COGNITO_USER_POOL_ID": "",
        "VITE_COGNITO_USER_POOL_CLIENT_ID": "",
    }


def test_cognito_exchange_issues_a_server_session():
    expires = datetime(2026, 10, 28, tzinfo=timezone.utc)
    with patch.dict(os.environ, cognito_env(), clear=False), patch.object(
        auth_service, "verify_cognito_token", return_value=CLAIMS
    ), patch.object(auth_service, "cognito_user", return_value=USER), patch.object(
        auth_service, "create_session", return_value=("raw-session-cookie", expires)
    ) as create, patch.object(auth_service, "auth_provider", return_value="cognito"):
        token, actual_expiry, user = auth_service.cognito_session(
            CognitoSessionIn(idToken="a.valid.jwt.token.value")
        )

    create.assert_called_once_with(USER[0])
    assert token == "raw-session-cookie"
    assert actual_expiry is expires
    assert user == USER


def test_cognito_exchange_is_disabled_when_database_provider_is_selected():
    with patch.object(auth_service, "auth_provider", return_value="database"):
        with pytest.raises(HTTPException) as error:
            auth_service.cognito_session(CognitoSessionIn(idToken="a.valid.jwt.token.value"))
    assert error.value.status_code == 409


def test_cognito_route_sets_an_httponly_cookie_without_returning_the_token():
    expires = datetime(2026, 10, 28, tzinfo=timezone.utc)
    response = Response()
    payload = CognitoSessionIn(idToken="a.valid.jwt.token.value")
    with patch.object(
        authentication_routes,
        "cognito_session",
        return_value=("raw-session-cookie", expires, USER),
    ):
        result = authentication_routes.cognito_login(payload, response)

    assert result == {
        "expiresAt": expires,
        "user": {"id": USER[0], "email": USER[1], "displayName": USER[2]},
    }
    cookie = response.headers["set-cookie"].lower()
    assert "securehub_session=raw-session-cookie" in cookie
    assert "httponly" in cookie


@pytest.mark.parametrize(
    "claims,status",
    [
        ({**CLAIMS, "aud": "different-client"}, 401),
        ({**CLAIMS, "token_use": "access"}, 401),
        ({**CLAIMS, "email_verified": False}, 403),
        ({key: value for key, value in CLAIMS.items() if key != "sub"}, 403),
    ],
)
def test_cognito_exchange_rejects_invalid_identity_claims(claims, status):
    with patch.dict(os.environ, cognito_env(), clear=False), patch.object(
        auth_service, "verify_cognito_token", return_value=claims
    ):
        with pytest.raises(HTTPException) as error:
            auth_service.verify_cognito_id_token("a.valid.jwt.token.value")
    assert error.value.status_code == status


def test_cognito_exchange_requires_backend_pool_configuration():
    with patch.dict(os.environ, cognito_env() | {"COGNITO_USER_POOL_ID": ""}, clear=False):
        with pytest.raises(HTTPException) as error:
            auth_service.verify_cognito_id_token("a.valid.jwt.token.value")
    assert error.value.status_code == 503


def test_cognito_identity_links_a_verified_existing_user_once():
    connection = QueuedConnection([None, ("user-1", "dev@example.com", "Dev User", None)])
    with patch.object(auth_service, "connect", return_value=connection):
        user = auth_service.cognito_user(CLAIMS)

    assert user == USER
    assert (
        "update users set cognito_sub=%s where id=%s",
        (CLAIMS["sub"], USER[0]),
    ) in connection.statements
    membership_insert = next(
        query for query, _ in connection.statements if "insert into project_members" in query
    )
    assert "from invitations" in membership_insert
    assert "'OWNER'" not in membership_insert
    assert any("update invitations set accepted_at" in query for query, _ in connection.statements)


def test_cognito_identity_refuses_an_email_linked_to_a_different_subject():
    connection = QueuedConnection(
        [None, ("user-1", "dev@example.com", "Dev User", "another-sub")]
    )
    with patch.object(auth_service, "connect", return_value=connection):
        with pytest.raises(HTTPException) as error:
            auth_service.cognito_user(CLAIMS)
    assert error.value.status_code == 409


def test_cognito_provider_accepts_its_hashed_securehub_session():
    connection = QueuedConnection([USER])
    with patch.dict(
        os.environ,
        cognito_env() | {"AUTH_PROVIDER": "cognito"},
        clear=False,
    ):
        resolved = actor("securehub-session", lambda: connection, "cognito", False)
    assert resolved == USER
