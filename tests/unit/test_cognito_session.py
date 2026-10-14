import os
import sys
import time
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
sys.path.insert(0, os.path.join(ROOT, "backend", "shared"))
sys.path.insert(0, os.path.join(ROOT, "backend", "services", "authentication"))

import auth_service
from securehub.models import CognitoSessionIn
from securehub.security import actor

POOL = "ap-southeast-2_TestPool"
CLIENT = "test-client-id"
ISSUER = f"https://cognito-idp.ap-southeast-2.amazonaws.com/{POOL}"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ENV = {"AUTH_PROVIDER": "cognito", "COGNITO_USER_POOL_ID": POOL, "COGNITO_APP_CLIENT_ID": CLIENT}


class FakeSigningKey:
    key = KEY.public_key()


class FakeKeys:
    """Stands in for the pool's JWKS endpoint: always returns our test public key."""

    def get_signing_key_from_jwt(self, token):
        return FakeSigningKey()


class FakeConnection:
    """Answers queries from a queue of fetchone rows and records statements."""

    def __init__(self, rows):
        self.rows, self.statements = list(rows), []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return self.rows.pop(0) if self.rows else None


def token(**overrides):
    now = int(time.time())
    claims = {
        "sub": "sub-123", "email": "Dev@Example.com", "email_verified": True, "name": "Dev",
        "token_use": "id", "iss": ISSUER, "aud": CLIENT, "iat": now, "exp": now + 300,
    }
    claims.update(overrides)
    signer = overrides.pop("_key", KEY) if "_key" in overrides else KEY
    claims.pop("_key", None)
    return jwt.encode(claims, signer, algorithm="RS256")


@pytest.fixture(autouse=True)
def cognito_env():
    with patch.dict(os.environ, ENV, clear=False):
        auth_service.get_settings.cache_clear()
        auth_service._jwks_clients[f"{ISSUER}/.well-known/jwks.json"] = FakeKeys()
        yield
    auth_service._jwks_clients.clear()
    auth_service.get_settings.cache_clear()


def test_verifies_a_valid_id_token():
    assert auth_service.verify_cognito_id_token(token())["sub"] == "sub-123"


@pytest.mark.parametrize(
    "overrides, status",
    [
        ({"aud": "another-client"}, 401),
        ({"iss": "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Other"}, 401),
        ({"exp": int(time.time()) - 10}, 401),
        ({"token_use": "access"}, 401),
        ({"email_verified": False}, 403),
        ({"_key": OTHER_KEY}, 401),
    ],
)
def test_rejects_untrusted_tokens(overrides, status):
    with pytest.raises(HTTPException) as error:
        auth_service.verify_cognito_id_token(token(**overrides))
    assert error.value.status_code == status


def test_links_an_existing_user_by_email_once():
    connection = FakeConnection([None, ("user-1", "dev@example.com", "Dev", None)])
    with patch.object(auth_service, "connect", return_value=connection):
        user = auth_service.cognito_user({"sub": "sub-123", "email": "Dev@Example.com"})
    assert user[0] == "user-1"
    assert ("update users set cognito_sub=%s where id=%s", ("sub-123", "user-1")) in connection.statements


def test_refuses_an_email_already_linked_to_another_identity():
    connection = FakeConnection([None, ("user-1", "dev@example.com", "Dev", "different-sub")])
    with patch.object(auth_service, "connect", return_value=connection):
        with pytest.raises(HTTPException) as error:
            auth_service.cognito_user({"sub": "sub-123", "email": "dev@example.com"})
    assert error.value.status_code == 409


def test_creates_a_new_user_without_project_access():
    connection = FakeConnection([None, None, ("user-2", "new@example.com", "New", "sub-9")])
    with patch.object(auth_service, "connect", return_value=connection):
        user = auth_service.cognito_user({"sub": "sub-9", "email": "new@example.com", "name": "New"})
    assert user[0] == "user-2"
    assert not any("project_members" in query for query, _ in connection.statements)


def test_exchanges_a_token_for_a_database_session():
    with patch.object(auth_service, "cognito_user", return_value=("user-1", "dev@example.com", "Dev")), \
         patch.object(auth_service, "create_session", return_value=("raw-token", "tomorrow")) as create:
        raw, _, user = auth_service.cognito_session(CognitoSessionIn(idToken=token()))
    create.assert_called_once_with("user-1")
    assert raw == "raw-token" and user[1] == "dev@example.com"


def test_exchange_is_refused_when_the_provider_is_not_cognito():
    with patch.dict(os.environ, {"AUTH_PROVIDER": "database"}):
        auth_service.get_settings.cache_clear()
        with pytest.raises(HTTPException) as error:
            auth_service.cognito_session(CognitoSessionIn(idToken=token()))
    assert error.value.status_code == 409


def test_unconfigured_pool_is_reported_not_guessed():
    with patch.dict(os.environ, {"COGNITO_USER_POOL_ID": ""}):
        with pytest.raises(HTTPException) as error:
            auth_service.verify_cognito_id_token(token())
    assert error.value.status_code == 503


def test_cognito_provider_accepts_database_sessions():
    connection = FakeConnection([("user-1", "dev@example.com", "Dev")])
    assert actor("raw-token", lambda: connection, "cognito", False)[0] == "user-1"
