import os
import sys
from collections import namedtuple
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import HTTPException, Response

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.domains.authentication import auth_service
from backend.domains.authentication import routes as authentication_routes
from backend.domains.authentication.schemas import CognitoSessionIn
from backend.shared.securehub.security import actor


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
USER = namedtuple("Row", "id email display_name")("user-1", "dev@example.com", "Dev User")
USER_ROW = namedtuple("Row", "id email display_name cognito_sub")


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

    create.assert_called_once_with(USER.id)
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
    connection = QueuedConnection([None, USER_ROW("user-1", "dev@example.com", "Dev User", None)])
    with patch.object(auth_service, "connect", return_value=connection):
        user = auth_service.cognito_user(CLAIMS)

    assert user == USER
    assert (
        "update users set cognito_sub=%s where id=%s",
        (CLAIMS["sub"], USER.id),
    ) in connection.statements
    membership_insert = next(
        query for query, _ in connection.statements if "insert into project_members" in query
    )
    assert "from invitations" in membership_insert
    granted_role = membership_insert.split("on conflict")[0]
    assert "'OWNER'" not in granted_role
    assert any("update invitations set accepted_at" in query for query, _ in connection.statements)


def test_cognito_identity_refuses_an_email_linked_to_a_different_subject():
    connection = QueuedConnection(
        [None, USER_ROW("user-1", "dev@example.com", "Dev User", "another-sub")]
    )
    with patch.object(auth_service, "connect", return_value=connection):
        with pytest.raises(HTTPException) as error:
            auth_service.cognito_user(CLAIMS)
    assert error.value.status_code == 409


def test_pending_invite_goes_to_the_subject_account_not_an_unlinked_row_with_that_email():
    # Linked account A changed its Cognito email to one that an unlinked legacy
    # row B also uses. The pending invitation must be applied to A only.
    claims = CLAIMS | {"email": "shared@example.com"}
    linked_a = USER_ROW("linked-a", "a@example.com", "Account A", claims["sub"])
    connection = QueuedConnection([linked_a])
    with patch.object(auth_service, "connect", return_value=connection):
        user = auth_service.cognito_user(claims)

    assert user == linked_a[:3]
    assert not any(query.startswith("update users") for query, _ in connection.statements)
    membership_params = next(
        params for query, params in connection.statements if "insert into project_members" in query
    )
    assert membership_params == ("linked-a", "shared@example.com", "linked-a")
    assert not any("unlinked-b" in map(str, params) for _, params in connection.statements)


def test_sign_in_never_applies_an_invitation_to_its_own_inviter():
    # An Owner invited their new Cognito email before users.email caught up.
    # Their own pending invitation must not change their role on sign-in.
    claims = CLAIMS | {"email": "new@example.com"}
    owner = USER_ROW("owner-id", "old@example.com", "Owner", claims["sub"])
    connection = QueuedConnection([owner])
    with patch.object(auth_service, "connect", return_value=connection):
        auth_service.cognito_user(claims)

    membership_query, membership_params = next(
        (query, params) for query, params in connection.statements if "insert into project_members" in query
    )
    assert "invited_by<>%s" in membership_query
    assert membership_params == ("owner-id", "new@example.com", "owner-id")
    preferences_query, preferences_params = next(
        (query, params)
        for query, params in connection.statements
        if "insert into notification_preferences" in query
    )
    assert "invited_by<>%s" in preferences_query
    assert preferences_params == ("owner-id", "new@example.com", "owner-id")


def test_sign_in_never_demotes_a_projects_last_owner():
    # The inviter left, so a pending lower-role invitation must not remove the
    # project's only Owner when that Owner signs in.
    connection = QueuedConnection([("owner-id", "owner@example.com", "Owner", CLAIMS["sub"])])
    with patch.object(auth_service, "connect", return_value=connection):
        auth_service.cognito_user(CLAIMS)

    membership_query = next(
        query for query, _ in connection.statements if "insert into project_members" in query
    )
    on_conflict = membership_query.split("on conflict")[1]
    assert "where excluded.role='OWNER' or project_members.role<>'OWNER'" in on_conflict
    assert "o.role='OWNER' and o.user_id<>excluded.user_id" in on_conflict
    # The self-issued invitation is still closed rather than left pending.
    assert any(query.startswith("update invitations set accepted_at") for query, _ in connection.statements)


def test_cognito_provider_accepts_its_hashed_securehub_session():
    connection = QueuedConnection([USER])
    with patch.dict(
        os.environ,
        cognito_env() | {"AUTH_PROVIDER": "cognito"},
        clear=False,
    ):
        resolved = actor("securehub-session", lambda: connection, "cognito")
    assert resolved == USER
