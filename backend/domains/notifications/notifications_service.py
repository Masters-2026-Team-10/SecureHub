"""Notification domain helpers owned by the Notifications service."""

from __future__ import annotations

import os
from typing import Any

from fastapi import HTTPException

from backend.shared.securehub.config import get_settings
from backend.shared.securehub.database import connect
from backend.domains.notifications.schemas import PreferenceIn
from backend.shared.securehub.security import actor as resolve_actor
from backend.shared.securehub.security import membership as require_membership


db = connect


def actor(credential: str | None) -> Any:
    """Resolve a request credential using shared authentication policy."""

    settings = get_settings()
    return resolve_actor(
        credential,
        db,
        settings.auth_provider,
        settings.demo_auth_enabled,
    )


def membership(
    project: str,
    credential: str | None,
    write: bool = False,
    owner: bool = False,
) -> tuple[Any, str]:
    """Require project membership and return the actor and role."""

    return require_membership(project, credential, db, actor, write, owner)


def list_notifications(project: str, credential: str | None) -> dict[str, Any]:
    """Return project-scoped notifications and the user's preferences."""

    user, _ = membership(project, credential)
    with db() as connection:
        preference = connection.execute(
            "select in_app,telegram,scan_completed,high_findings "
            "from notification_preferences where project_id=%s and user_id=%s",
            (project, user.id),
        ).fetchone()
        notifications = connection.execute(
            "select id,kind,title,body,link,read_at,created_at from notifications "
            "where project_id=%s and user_id=%s order by created_at desc limit 100",
            (project, user.id),
        ).fetchall()
    return {
        "preferences": (
            {
                "inApp": preference.in_app,
                "telegram": preference.telegram,
                "scanCompleted": preference.scan_completed,
                "highFindings": preference.high_findings,
            }
            if preference
            else {
                "inApp": True,
                "telegram": False,
                "scanCompleted": True,
                "highFindings": True,
            }
        ),
        "notifications": [
            {
                "id": notification.id,
                "kind": notification.kind,
                "title": notification.title,
                "body": notification.body,
                "link": notification.link,
                "readAt": notification.read_at,
                "createdAt": notification.created_at,
            }
            for notification in notifications
        ],
    }


def read_notification(
    project: str,
    notification_id: str,
    credential: str | None,
) -> dict[str, Any]:
    """Mark one project notification as read."""

    user, _ = membership(project, credential)
    with db() as connection:
        notification = connection.execute(
            "update notifications set read_at=coalesce(read_at,now()) "
            "where id=%s and project_id=%s and user_id=%s returning read_at",
            (notification_id, project, user.id),
        ).fetchone()
    if not notification:
        raise HTTPException(404, "notification not found")
    return {"readAt": notification.read_at}


def read_all_notifications(project: str, credential: str | None) -> dict[str, int]:
    """Mark all unread project notifications as read."""

    user, _ = membership(project, credential)
    with db() as connection:
        result = connection.execute(
            "update notifications set read_at=now() where project_id=%s "
            "and user_id=%s and read_at is null",
            (project, user.id),
        )
    return {"updated": result.rowcount}


def save_preferences(
    project: str,
    payload: PreferenceIn,
    credential: str | None,
) -> dict[str, bool]:
    """Validate and persist project notification preferences."""

    user, _ = membership(project, credential)
    if payload.telegram and not os.getenv("TELEGRAM_BOT_TOKEN"):
        raise HTTPException(400, "Telegram is not configured")
    if payload.telegram:
        with db() as connection:
            linked = connection.execute(
                "select 1 from telegram_connections where user_id=%s",
                (user.id,),
            ).fetchone()
        if not linked:
            raise HTTPException(
                400,
                "connect your Telegram account before enabling delivery",
            )
    with db() as connection:
        connection.execute(
            "insert into notification_preferences "
            "(project_id,user_id,in_app,telegram,scan_completed,high_findings) "
            "values(%s,%s,%s,%s,%s,%s) on conflict(project_id,user_id) do update "
            "set in_app=excluded.in_app,telegram=excluded.telegram,"
            "scan_completed=excluded.scan_completed,"
            "high_findings=excluded.high_findings,updated_at=now()",
            (
                project,
                user.id,
                payload.in_app,
                payload.telegram,
                payload.scan_completed,
                payload.high_findings,
            ),
        )
    return {"saved": True}
