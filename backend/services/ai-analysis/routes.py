"""HTTP routes owned by the AI Analysis service."""

import os
import secrets

from fastapi import APIRouter, Header, HTTPException
from securehub.models import AIGuardrailsIn, AISettingsIn, ChatIn, TelegramChatIn

from ai_service import (
    ai_guardrails_for_user,
    ai_provider_details,
    ai_settings_for_user,
    analyze_finding_for_user,
    analyze_scan_for_user,
    analyses_for_user,
    chat_for_user,
    conversation_messages_for_user,
    conversations_for_user,
    create_analysis,
    db,
    guardrails_for,
    membership,
    membership_for_user,
    save_ai_guardrails_for_user,
    save_ai_settings_for_user,
    telegram_chat,
)


SERVICE = "ai-analysis"
router = APIRouter()


def _require_internal_token(authorization: str | None) -> None:
    """Authenticate service-to-service requests with the shared internal token."""

    expected = os.getenv("INTERNAL_TOKEN")
    if not expected or not secrets.compare_digest(authorization or "", "Bearer " + expected):
        raise HTTPException(403, "invalid internal service credential")


def _internal_membership(
    project: str,
    authorization: str | None,
    user_id: str | None,
    *,
    write: bool = False,
    owner: bool = False,
):
    """Authenticate an internal caller and authorize its project user."""

    _require_internal_token(authorization)
    return membership_for_user(project, user_id, write=write, owner=owner)


@router.get("/api/internal/ai/projects/{project}/provider")
def internal_provider_details(project: str, authorization: str | None = Header(None)):
    _require_internal_token(authorization)
    return ai_provider_details(project)


@router.get("/api/internal/ai/projects/{project}/guardrails")
def internal_guardrails(project: str, authorization: str | None = Header(None)):
    _require_internal_token(authorization)
    return guardrails_for(project)


@router.post("/api/internal/ai/projects/{project}/telegram-chat")
def internal_telegram_chat(
    project: str,
    payload: TelegramChatIn,
    authorization: str | None = Header(None),
):
    _require_internal_token(authorization)
    return telegram_chat(project, payload)


@router.get("/api/v1/projects/{project}/ai-settings")
def get_ai_settings(project: str, x_demo_user: str | None = Header(None)):
    user, role = membership(project, x_demo_user)
    return ai_settings_for_user(project, user, role)


@router.put("/api/v1/projects/{project}/ai-settings")
def save_ai_settings(project: str, payload: AISettingsIn, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user, owner=True)
    return save_ai_settings_for_user(project, payload, user)


@router.get("/api/v1/projects/{project}/ai-guardrails")
def get_ai_guardrails(project: str, x_demo_user: str | None = Header(None)):
    _, role = membership(project, x_demo_user)
    return ai_guardrails_for_user(project, role)


@router.put("/api/v1/projects/{project}/ai-guardrails")
def save_ai_guardrails(project: str, payload: AIGuardrailsIn, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user, owner=True)
    return save_ai_guardrails_for_user(project, payload, user)


@router.post("/api/v1/projects/{project}/scans/{scan_id}/analysis", status_code=201)
def analyze_scan(project: str, scan_id: str, force: bool = False, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user, write=True)
    return analyze_scan_for_user(project, scan_id, force, user)


@router.post("/api/v1/projects/{project}/findings/{finding}/analysis", status_code=201)
def analyze_finding(project: str, finding: str, force: bool = False, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user, write=True)
    return analyze_finding_for_user(project, finding, force, user)


@router.get("/api/v1/projects/{project}/analyses")
def analyses(
    project: str,
    scan_id: str | None = None,
    finding_id: str | None = None,
    x_demo_user: str | None = Header(None),
):
    membership(project, x_demo_user)
    return analyses_for_user(project, scan_id, finding_id)


@router.get("/api/v1/projects/{project}/ai/conversations")
def conversations(project: str, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user)
    return conversations_for_user(project, user)


@router.get("/api/v1/projects/{project}/ai/conversations/{conversation_id}/messages")
def conversation_messages(project: str, conversation_id: str, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user)
    return conversation_messages_for_user(project, conversation_id, user)


@router.post("/api/v1/projects/{project}/ai/chat")
def chat(project: str, payload: ChatIn, x_demo_user: str | None = Header(None)):
    user, _ = membership(project, x_demo_user)
    return chat_for_user(project, payload, user)


@router.get("/api/internal/ai/compat/projects/{project}/ai-settings")
def internal_get_ai_settings(
    project: str,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, role = _internal_membership(project, authorization, x_internal_user_id)
    return ai_settings_for_user(project, user, role)


@router.put("/api/internal/ai/compat/projects/{project}/ai-settings")
def internal_save_ai_settings(
    project: str,
    payload: AISettingsIn,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id, owner=True)
    return save_ai_settings_for_user(project, payload, user)


@router.get("/api/internal/ai/compat/projects/{project}/ai-guardrails")
def internal_get_ai_guardrails(
    project: str,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    _, role = _internal_membership(project, authorization, x_internal_user_id)
    return ai_guardrails_for_user(project, role)


@router.put("/api/internal/ai/compat/projects/{project}/ai-guardrails")
def internal_save_ai_guardrails(
    project: str,
    payload: AIGuardrailsIn,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id, owner=True)
    return save_ai_guardrails_for_user(project, payload, user)


@router.post("/api/internal/ai/compat/projects/{project}/scans/{scan_id}/analysis", status_code=201)
def internal_analyze_scan(
    project: str,
    scan_id: str,
    force: bool = False,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id, write=True)
    return analyze_scan_for_user(project, scan_id, force, user)


@router.post("/api/internal/ai/compat/projects/{project}/findings/{finding}/analysis", status_code=201)
def internal_analyze_finding(
    project: str,
    finding: str,
    force: bool = False,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id, write=True)
    return analyze_finding_for_user(project, finding, force, user)


@router.get("/api/internal/ai/compat/projects/{project}/analyses")
def internal_analyses(
    project: str,
    scan_id: str | None = None,
    finding_id: str | None = None,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    _internal_membership(project, authorization, x_internal_user_id)
    return analyses_for_user(project, scan_id, finding_id)


@router.get("/api/internal/ai/compat/projects/{project}/ai/conversations")
def internal_conversations(
    project: str,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id)
    return conversations_for_user(project, user)


@router.get("/api/internal/ai/compat/projects/{project}/ai/conversations/{conversation_id}/messages")
def internal_conversation_messages(
    project: str,
    conversation_id: str,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id)
    return conversation_messages_for_user(project, conversation_id, user)


@router.post("/api/internal/ai/compat/projects/{project}/ai/chat")
def internal_chat(
    project: str,
    payload: ChatIn,
    authorization: str | None = Header(None),
    x_internal_user_id: str | None = Header(None),
):
    user, _ = _internal_membership(project, authorization, x_internal_user_id)
    return chat_for_user(project, payload, user)


@router.post("/api/internal/ai/projects/{project}/scans/{scan_id}", status_code=201)
def internal_scan_analysis(project: str, scan_id: str, authorization: str | None = Header(None)):
    _require_internal_token(authorization)
    with db() as connection:
        requester = connection.execute(
            "select u.id,u.email,u.display_name from project_members m join users u on u.id=m.user_id "
            "where m.project_id=%s order by case m.role when 'OWNER' then 0 else 1 end limit 1",
            (project,),
        ).fetchone()
    if not requester:
        raise HTTPException(404, "project has no analysis requester")
    return create_analysis(project, requester, scan_id=scan_id)


def register_routes(app):
    """Register this domain's routes on the service application."""

    app.include_router(router)
