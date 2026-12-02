from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app.middleware import CsrfProtectionMiddleware, SessionIdentityMiddleware
from backend.domains.authentication import auth_service, routes as auth_routes


def csrf_client():
    actions = []
    app = FastAPI()

    @app.api_route("/api/v1/example", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def example():
        actions.append("performed")
        return {"ok": True}

    @app.post("/api/v1/auth/login")
    def login():
        actions.append("login")
        return {"ok": True}

    app.add_middleware(SessionIdentityMiddleware)
    app.add_middleware(CsrfProtectionMiddleware)
    return TestClient(app), actions


def test_csrf_proof_is_session_bound_and_constant_time_validated():
    token = auth_service.create_csrf_token("first-session")

    assert token == auth_service.create_csrf_token("first-session")
    assert token != auth_service.create_csrf_token("second-session")
    assert auth_service.csrf_proof_valid("first-session", token)
    assert not auth_service.csrf_proof_valid("second-session", token)
    assert not auth_service.csrf_proof_valid("first-session", "invalid")
    assert not auth_service.csrf_proof_valid("first-session", "x" * 10_000)


def test_csrf_token_endpoint_requires_authentication():
    app = FastAPI()
    auth_routes.register_routes(app)
    client = TestClient(app)

    assert client.get("/api/v1/auth/csrf-token").status_code == 401


def test_csrf_token_endpoint_returns_session_bound_no_store_token():
    app = FastAPI()
    auth_routes.register_routes(app)
    client = TestClient(app)
    user = ("user-1", "owner@example.com", "Owner")

    with patch.object(auth_routes, "current_user", return_value=user) as current_user:
        response = client.get(
            "/api/v1/auth/csrf-token",
            headers={"Cookie": "securehub_session=cookie-token"},
        )

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {
        "csrfToken": auth_service.create_csrf_token("cookie-token")
    }
    current_user.assert_called_once_with("cookie-token")


def test_safe_cookie_request_does_not_require_csrf_proof():
    client, actions = csrf_client()

    response = client.get(
        "/api/v1/example",
        headers={"Cookie": "securehub_session=cookie-token"},
    )

    assert response.status_code == 200
    assert actions == ["performed"]


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_unsafe_cookie_request_requires_valid_csrf_proof(method):
    client, actions = csrf_client()
    headers = {"Cookie": "securehub_session=cookie-token"}

    missing = client.request(method, "/api/v1/example", headers=headers)
    invalid = client.request(
        method,
        "/api/v1/example",
        headers={**headers, "X-CSRF-Token": "invalid"},
    )
    valid = client.request(
        method,
        "/api/v1/example",
        headers={
            **headers,
            "X-CSRF-Token": auth_service.create_csrf_token("cookie-token"),
        },
    )

    assert missing.status_code == 403
    assert missing.json() == {"detail": "CSRF validation failed."}
    assert invalid.status_code == 403
    assert valid.status_code == 200
    assert actions == ["performed"]


def test_bearer_request_does_not_require_cookie_csrf_proof():
    client, actions = csrf_client()

    response = client.post(
        "/api/v1/example",
        headers={"Authorization": "Bearer bearer-token"},
    )

    assert response.status_code == 200
    assert actions == ["performed"]


def test_cookie_authentication_still_requires_proof_when_bearer_is_also_present():
    client, actions = csrf_client()

    response = client.post(
        "/api/v1/example",
        headers={
            "Cookie": "securehub_session=cookie-token",
            "Authorization": "Bearer bearer-token",
        },
    )

    assert response.status_code == 403
    assert actions == []


def test_session_creation_can_replace_an_expired_cookie_without_csrf_proof():
    client, actions = csrf_client()

    response = client.post(
        "/api/v1/auth/login",
        headers={"Cookie": "securehub_session=expired-token"},
    )

    assert response.status_code == 200
    assert actions == ["login"]
