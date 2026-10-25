"""HTTP routes owned by the Telegram service."""

from fastapi import APIRouter, Header, Response

from backend.domains.telegram.telegram_service import (
    create_link,
    disconnect,
    handle_webhook,
    project_status,
    start_telegram_runtime,
    stop_telegram_runtime,
)


SERVICE = "telegram"
router = APIRouter()


@router.get("/api/v1/projects/{project}/telegram")
def telegram_status(project: str, x_demo_user: str | None = Header(None)):
    return project_status(project, x_demo_user)


@router.post("/api/v1/projects/{project}/telegram/link")
def telegram_link(project: str, x_demo_user: str | None = Header(None)):
    return create_link(project, x_demo_user)


@router.delete("/api/v1/projects/{project}/telegram", status_code=204)
def telegram_disconnect(project: str, x_demo_user: str | None = Header(None)):
    disconnect(project, x_demo_user)
    return Response(status_code=204)


@router.post("/api/v1/telegram/webhook", status_code=204)
def telegram_webhook(
    payload: dict,
    x_telegram_bot_api_secret_token: str | None = Header(None),
):
    handle_webhook(payload, x_telegram_bot_api_secret_token)
    return Response(status_code=204)


def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
    try:
        app.add_event_handler("startup", start_telegram_runtime)
        app.add_event_handler("shutdown", stop_telegram_runtime)
    except Exception:
        @app.on_event("startup")
        async def _startup_telegram():
            start_telegram_runtime()

        @app.on_event("shutdown")
        async def _shutdown_telegram():
            stop_telegram_runtime()
