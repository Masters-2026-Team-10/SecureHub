"""HTTP routes owned by the authentication service."""

from fastapi import APIRouter, Header, Request, Response

from backend.domains.authentication.schemas import CognitoSessionIn, LoginIn, PasswordChangeIn
from backend.shared.securehub import routing
from backend.domains.authentication.auth_service import (
    authentication_config,
    authenticate_user,
    change_password,
    cognito_session,
    create_csrf_token,
    auth_provider,
    csrf_token,
    current_user,
    initialize_local_passwords,
    revoke_session,
    session_cookie_options,
)

SERVICE = "authentication"
router = APIRouter()


@router.get("/api/v1/auth/config")
def auth_config():
    return authentication_config()


@router.post("/api/v1/auth/login")
def login(payload: LoginIn, request: Request, response: Response):
    token, expires, row = authenticate_user(payload)
    secure, max_age = session_cookie_options()
    response.set_cookie(
        "securehub_session",
        token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    result = {
        "expiresAt": expires,
        "user": {"id": row[0], "email": row[1], "displayName": row[2]},
    }
    if request.headers.get("x-securehub-cli") == "1" and not request.headers.get("origin"):
        result["token"] = token
    return result


@router.post("/api/v1/auth/cognito/session")
def cognito_login(payload: CognitoSessionIn, response: Response):
    token, expires, row = cognito_session(payload)
    secure, max_age = session_cookie_options()
    response.set_cookie(
        "securehub_session",
        token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    return {
        "expiresAt": expires,
        "user": {"id": row[0], "email": row[1], "displayName": row[2]},
    }


@router.get("/api/v1/auth/csrf")
def csrf_proof(x_demo_user: str | None = Header(None)):
    """Issue the session-bound proof browsers attach to unsafe requests."""

    return {"token": csrf_token(x_demo_user)}


@router.post("/api/v1/auth/logout", status_code=204)
def logout(response: Response, x_demo_user: str | None = Header(None)):
    revoke_session(x_demo_user)
    response.delete_cookie("securehub_session", path="/")
    response.status_code = 204
    return response


@router.post("/api/v1/auth/password/change", status_code=204)
def password_change(
    payload: PasswordChangeIn,
    x_demo_user: str | None = Header(None),
):
    change_password(x_demo_user, payload)
    return Response(status_code=204)


@router.get("/api/v1/auth/csrf-token")
def csrf_token(request: Request, response: Response, x_demo_user: str | None = Header(None)):
    credential = x_demo_user or routing.add_session_header(dict(request.headers)).get("x-demo-user")
    current_user(credential)
    response.headers["Cache-Control"] = "no-store"
    return {"csrfToken": create_csrf_token(credential or "")}


@router.get("/api/v1/auth/me")
def me(x_demo_user: str | None = Header(None)):
    user = current_user(x_demo_user)
    return {
        "id": user[0],
        "email": user[1],
        "displayName": user[2],
        "provider": auth_provider(),
    }


def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
