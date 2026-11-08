import hashlib
import os
import sys
from unittest.mock import patch

import pytest
from fastapi import HTTPException

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHARED = os.path.join(ROOT, "backend", "shared")
PROJECT_SERVICE = os.path.join(ROOT, "backend", "domains", "projects")
sys.path.insert(0, SHARED)
sys.path.insert(0, PROJECT_SERVICE)

from backend.domains.projects import project_service, routes
from backend.domains.projects.schemas import RoleIn
from backend.domains.projects.schemas import InviteIn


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


def test_membership_delegates_to_shared_policy_with_project_scope():
    user = ("user-id", "owner@example.com", "Owner")
    with patch.object(project_service, "require_membership", return_value=(user, "OWNER")) as required:
        assert project_service.membership("project-id", "credential", write=True, owner=True) == (user, "OWNER")
    required.assert_called_once_with(
        "project-id",
        "credential",
        project_service.db,
        project_service.actor,
        True,
        True,
    )


def test_platform_admin_requirement_rejects_non_admin():
    with patch.object(project_service, "actor", return_value=("id", "user@example.com", "User")):
        with patch.object(project_service, "is_platform_admin", return_value=False):
            with pytest.raises(HTTPException) as error:
                project_service.require_platform_admin("credential")
    assert error.value.status_code == 403


def test_repository_validation_preserves_github_contract():
    project_service.validate_repository_url("https://github.com/example/repository.git")
    project_service.validate_branch_name("feature/security-fix")
    with pytest.raises(HTTPException, match="HTTPS github.com"):
        project_service.validate_repository_url("https://example.com/repository.git")
    with pytest.raises(HTTPException, match="invalid branch name"):
        project_service.validate_branch_name("feature name")


class FakeGithubResponse:
    def __init__(self, payload, status_code=200):
        self.payload = payload
        self.status_code = status_code

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


def test_github_default_branch_reads_public_repository_metadata():
    with patch.object(
        project_service.httpx,
        "get",
        return_value=FakeGithubResponse({"default_branch": "master"}),
    ) as fetched:
        assert project_service.github_default_branch("https://github.com/ezecto/juice-shop.git") == "master"
    assert fetched.call_args.args[0] == "https://api.github.com/repos/ezecto/juice-shop"


def test_github_default_branch_rejects_urls_outside_the_repository_contract():
    with patch.object(project_service.httpx, "get") as fetched:
        with pytest.raises(HTTPException) as unauthorized:
            project_service.github_default_branch("https://gitlab.com/example/repository.git")
        with pytest.raises(HTTPException) as nested:
            project_service.github_default_branch("https://github.com/example/repository/sub.git")
    assert unauthorized.value.status_code == 400
    assert nested.value.status_code == 400
    fetched.assert_not_called()


def test_github_default_branch_reports_missing_repository_and_network_failure():
    request = project_service.httpx.Request("GET", "https://api.github.com/repos/example/missing")
    missing = project_service.httpx.HTTPStatusError(
        "not found",
        request=request,
        response=project_service.httpx.Response(404, request=request),
    )
    with patch.object(project_service.httpx, "get", side_effect=missing):
        with pytest.raises(HTTPException) as not_found:
            project_service.github_default_branch("https://github.com/example/missing.git")
    assert not_found.value.status_code == 404

    with patch.object(project_service.httpx, "get", side_effect=project_service.httpx.ConnectError("offline")):
        with pytest.raises(HTTPException) as unavailable:
            project_service.github_default_branch("https://github.com/example/missing.git")
    assert unavailable.value.status_code == 502


def test_database_invitation_creates_user_and_hashes_tokens():
    connection = FakeConnection()
    with patch.dict(os.environ, {"AUTH_PROVIDER": "database"}, clear=False):
        project_service.get_settings.cache_clear()
        with patch.object(project_service, "db", return_value=connection):
            with patch.object(project_service, "auth_provider", return_value="database"):
                with patch.object(project_service.secrets, "token_urlsafe", side_effect=["invite-token", "temporary-password"]):
                    with patch.object(project_service, "password_hash", return_value="password-hash"):
                        result = project_service.create_invitation(
                            "project-id",
                            InviteIn(email="new@example.com", role="EDITOR"),
                            ("owner-id", "owner@example.com", "Owner"),
                        )
    assert result["accepted"] is True
    assert result["acceptanceToken"] is None
    assert result["temporaryPassword"] == "temporary-password"
    statements = connection.cursor.statements
    user_insert = next(params for query, params in statements if query.startswith("insert into users"))
    invitation_insert = next(params for query, params in statements if query.startswith("insert into invitations"))
    assert user_insert[3] == "password-hash"
    assert invitation_insert[4] == hashlib.sha256(b"invite-token").hexdigest()


def test_non_database_invitation_returns_acceptance_token_without_user_creation():
    connection = FakeConnection()
    with patch.object(project_service, "db", return_value=connection):
        with patch.object(project_service, "auth_provider", return_value="okta"):
            with patch.object(project_service.secrets, "token_urlsafe", return_value="invite-token"):
                result = project_service.create_invitation(
                    "project-id",
                    InviteIn(email="new@example.com", role="VIEWER"),
                    ("owner-id", "owner@example.com", "Owner"),
                )
    assert result["accepted"] is False
    assert result["temporaryPassword"] is None
    assert result["acceptanceToken"] == "invite-token"
    assert not any(query.startswith("insert into users") for query, _ in connection.cursor.statements)


def test_cognito_invitation_for_unknown_email_waits_for_verified_sign_in():
    connection = FakeConnection(None)
    with patch.object(project_service, "db", return_value=connection):
        with patch.object(project_service, "auth_provider", return_value="cognito"):
            with patch.object(project_service.secrets, "token_urlsafe", return_value="invite-token"):
                result = project_service.create_invitation(
                    "project-id",
                    InviteIn(email=" Invitee@example.com ", role="EDITOR"),
                    ("owner-id", "owner@example.com", "Owner"),
                )

    assert result["accepted"] is False
    assert result["acceptanceToken"] is None
    assert "verified email" in result["warning"]
    statements = connection.cursor.statements
    assert not any(query.startswith("insert into users") for query, _ in statements)
    assert not any("insert into project_members" in query for query, _ in statements)


def test_cognito_invitation_grants_existing_user_before_first_cognito_sign_in():
    connection = FakeConnection(("invitee-id", None))
    with patch.object(project_service, "db", return_value=connection):
        with patch.object(project_service, "auth_provider", return_value="cognito"):
            with patch.object(project_service.secrets, "token_urlsafe", return_value="invite-token"):
                result = project_service.create_invitation(
                    "project-id",
                    InviteIn(email="invitee@example.com", role="EDITOR"),
                    ("owner-id", "owner@example.com", "Owner"),
                )

    assert result["accepted"] is True
    assert result["warning"] is None
    statements = connection.cursor.statements
    member_insert = next(params for query, params in statements if "insert into project_members" in query)
    assert member_insert == ("project-id", "invitee-id", "EDITOR")
    # Left open so first Cognito sign-in applies it to the account Cognito resolves.
    invitation_insert = next(params for query, params in statements if query.startswith("insert into invitations"))
    assert invitation_insert[7] is None


@pytest.mark.parametrize("provider", ["database", "cognito", "demo"])
def test_owner_cannot_change_own_access_by_invitation(provider):
    connection = FakeConnection(("owner-id", "cognito-sub"))
    with patch.object(project_service, "db", return_value=connection):
        with patch.object(project_service, "auth_provider", return_value=provider):
            with pytest.raises(HTTPException) as rejected:
                project_service.create_invitation(
                    "project-id",
                    InviteIn(email="owner@example.com", role="VIEWER"),
                    ("owner-id", "owner@example.com", "Owner"),
                )

    assert rejected.value.status_code == 400
    assert not any(
        query.startswith(("insert into invitations", "insert into project_members"))
        for query, _ in connection.cursor.statements
    )


def test_cognito_invitation_grants_role_to_an_already_linked_identity():
    connection = FakeConnection(("invitee-id", "cognito-sub"))
    with patch.object(project_service, "db", return_value=connection):
        with patch.object(project_service, "auth_provider", return_value="cognito"):
            with patch.object(project_service.secrets, "token_urlsafe", return_value="invite-token"):
                result = project_service.create_invitation(
                    "project-id",
                    InviteIn(email="invitee@example.com", role="VIEWER"),
                    ("owner-id", "owner@example.com", "Owner"),
                )

    assert result["accepted"] is True
    assert result["acceptanceToken"] is None
    statements = connection.cursor.statements
    assert any("insert into project_members" in query for query, _ in statements)
    invitation_insert = next(params for query, params in statements if query.startswith("insert into invitations"))
    assert invitation_insert[7] is not None


def test_removing_a_member_closes_their_open_invitation():
    connection = FakeConnection(("member-id",))
    owner = ("owner-id", "owner@example.com", "Owner")
    with patch.object(routes, "membership", return_value=(owner, "OWNER")):
        with patch.object(routes, "db", return_value=connection):
            routes.remove_member("project-id", "member-id", None)
    closed = [
        params for query, params in connection.cursor.statements if query.startswith("update invitations set expires_at")
    ]
    assert closed == [("project-id", "member-id")]


def test_changing_a_role_updates_their_open_invitation():
    connection = FakeConnection(("member-id",))
    owner = ("owner-id", "owner@example.com", "Owner")
    with patch.object(routes, "membership", return_value=(owner, "OWNER")):
        with patch.object(routes, "db", return_value=connection):
            routes.change_role("project-id", "member-id", RoleIn(role="VIEWER"), None)
    updated = [
        params for query, params in connection.cursor.statements if query.startswith("update invitations set role")
    ]
    assert updated == [("VIEWER", "project-id", "member-id")]


class FakeResponse:
    def __init__(self, content_type, body, status_code=200, headers=None):
        self.status_code = status_code
        self.headers = {"content-type": content_type, **(headers or {})}
        self.body = body
        self.encoding = "utf-8"

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def raise_for_status(self):
        return None

    def iter_bytes(self):
        yield self.body


def test_security_document_fetch_extracts_html_and_returns_digest():
    body = b"<html><script>ignore</script><body>" + (b"trusted reference text " * 3) + b"</body></html>"
    response = FakeResponse("text/html; charset=utf-8", body)
    with patch.object(project_service.httpx, "stream", return_value=response):
        final_url, content_type, text, digest = project_service.fetch_security_document("https://example.com/security")
    assert final_url == "https://example.com/security"
    assert content_type == "text/html"
    assert "ignore" not in text
    assert "trusted reference text" in text
    assert digest == hashlib.sha256(body).hexdigest()


def test_security_document_fetch_rejects_unsupported_and_oversized_content():
    with patch.object(
        project_service.httpx,
        "stream",
        return_value=FakeResponse("application/json", b"{}"),
    ):
        with pytest.raises(HTTPException) as unsupported:
            project_service.fetch_security_document("https://example.com/security")
    assert unsupported.value.status_code == 415

    response = FakeResponse("text/plain", b"x" * 50)
    with patch.dict(os.environ, {"SECURITY_DOCUMENT_MAX_BYTES": "10"}, clear=False):
        with patch.object(project_service.httpx, "stream", return_value=response):
            with pytest.raises(HTTPException) as oversized:
                project_service.fetch_security_document("https://example.com/security")
    assert oversized.value.status_code == 413
