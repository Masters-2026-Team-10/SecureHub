"""HTTP routes owned by the Notifications service."""

from fastapi import APIRouter, Header
from backend.domains.notifications.schemas import PreferenceIn

from backend.domains.notifications.notifications_service import (
    list_notifications as list_notifications_for_project,
    read_all_notifications as read_all_for_project,
    read_notification as read_one_notification,
    save_preferences,
)

SERVICE = 'notifications'
router = APIRouter()
@router.get("/api/v1/projects/{project}/notifications")
def list_notifications(project:str,x_demo_user:str|None=Header(None)):
    return list_notifications_for_project(project, x_demo_user)

@router.patch("/api/v1/projects/{project}/notifications/{notification_id}")
def read_notification(project:str,notification_id:str,x_demo_user:str|None=Header(None)):
    return read_one_notification(project, notification_id, x_demo_user)

@router.post("/api/v1/projects/{project}/notifications/read-all")
def read_all_notifications(project:str,x_demo_user:str|None=Header(None)):
    return read_all_for_project(project, x_demo_user)

@router.put("/api/v1/projects/{project}/notification-preferences")
def preferences(project:str,payload:PreferenceIn,x_demo_user:str|None=Header(None)):
    return save_preferences(project, payload, x_demo_user)

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
