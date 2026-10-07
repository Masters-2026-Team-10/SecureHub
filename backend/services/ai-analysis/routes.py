"""HTTP routes owned by the AI Analysis service."""

import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException
from securehub.models import AIGuardrailsIn, AISettingsIn, ChatIn, TelegramChatIn

from ai_service import (
    audit,
    ai_provider_details,
    configured_ai_providers,
    create_analysis,
    db,
    existing_analysis,
    guardrails_for,
    membership,
    monthly_ai_usage,
    project_ai_provider,
    redact_analysis_value,
    run_security_chat,
    telegram_chat,
)

SERVICE = 'ai-analysis'
router = APIRouter()


def _require_internal_token(authorization: str | None) -> None:
    """Authenticate service-to-service requests with the shared internal token."""

    expected = os.getenv("INTERNAL_TOKEN")
    if not expected or not secrets.compare_digest(authorization or "", "Bearer " + expected):
        raise HTTPException(403, "invalid internal service credential")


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
def get_ai_settings(project:str,x_demo_user:str|None=Header(None)):
    _,role=membership(project,x_demo_user)
    return {**ai_provider_details(project),"canManage":role=="OWNER"}

@router.put("/api/v1/projects/{project}/ai-settings")
def save_ai_settings(project:str,payload:AISettingsIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True); provider=payload.provider.lower()
    if not configured_ai_providers().get(provider): raise HTTPException(400,f"{provider} is not configured or is not allowed by the administrator")
    with db() as c: c.execute("insert into project_ai_settings(project_id,provider,updated_by,updated_at) values(%s,%s,%s,now()) on conflict(project_id) do update set provider=excluded.provider,updated_by=excluded.updated_by,updated_at=now()",(project,provider,u[0]))
    return {**ai_provider_details(project),"canManage":True}

@router.get("/api/v1/projects/{project}/ai-guardrails")
def get_ai_guardrails(project:str,x_demo_user:str|None=Header(None)):
    _,role=membership(project,x_demo_user)
    rules=guardrails_for(project); used=monthly_ai_usage(project); budget=rules["monthlyTokenBudget"]
    return {**rules,"tokensUsed":used,"tokensRemaining":max(0,budget-used),"usagePercent":round(min(100,used*100/budget),1),"usageResetsAt":(datetime.now(timezone.utc).replace(day=1,hour=0,minute=0,second=0,microsecond=0)+timedelta(days=32)).replace(day=1),"canManage":role=="OWNER"}

@router.put("/api/v1/projects/{project}/ai-guardrails")
def save_ai_guardrails(project:str,payload:AIGuardrailsIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    allowed={"ollama","cloudflare","groq","demo"}
    if not payload.allowed_providers or any(x not in allowed for x in payload.allowed_providers): raise HTTPException(400,"allowed providers contains an unsupported value")
    with db() as c: c.execute("insert into project_ai_guardrails(project_id,allow_hosted_ai,redact_secrets,require_human_review,max_findings,updated_by,updated_at,redact_pii,max_reference_chars,min_confidence,monthly_token_budget,allowed_providers) values(%s,%s,%s,%s,%s,%s,now(),%s,%s,%s,%s,%s) on conflict(project_id) do update set allow_hosted_ai=excluded.allow_hosted_ai,redact_secrets=excluded.redact_secrets,require_human_review=excluded.require_human_review,max_findings=excluded.max_findings,updated_by=excluded.updated_by,updated_at=now(),redact_pii=excluded.redact_pii,max_reference_chars=excluded.max_reference_chars,min_confidence=excluded.min_confidence,monthly_token_budget=excluded.monthly_token_budget,allowed_providers=excluded.allowed_providers",(project,payload.allow_hosted_ai,payload.redact_secrets,payload.require_human_review,payload.max_findings,u[0],payload.redact_pii,payload.max_reference_chars,payload.min_confidence,payload.monthly_token_budget,payload.allowed_providers))
    audit(project,u,"AI_GUARDRAILS_UPDATED","project",project,{"allowedProviders":payload.allowed_providers})
    rules=guardrails_for(project); used=monthly_ai_usage(project)
    return {**rules,"tokensUsed":used,"tokensRemaining":max(0,rules["monthlyTokenBudget"]-used),"usagePercent":round(min(100,used*100/rules["monthlyTokenBudget"]),1),"canManage":True}

@router.post("/api/v1/projects/{project}/scans/{scan_id}/analysis",status_code=201)
def analyze_scan(project:str,scan_id:str,force:bool=False,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    with db() as c:
        if not c.execute("select 1 from scan_requests where id=%s and project_id=%s and status='SUCCEEDED'",(scan_id,project)).fetchone(): raise HTTPException(409,"only a completed project scan can be analyzed")
    if not force:
        cached=existing_analysis(project,scan_id=scan_id)
        if cached: return cached
    return create_analysis(project,u,scan_id=scan_id)

@router.post("/api/v1/projects/{project}/findings/{finding}/analysis",status_code=201)
def analyze_finding(project:str,finding:str,force:bool=False,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    if not force:
        cached=existing_analysis(project,finding_id=finding)
        if cached: return cached
    return create_analysis(project,u,finding_id=finding)

@router.get("/api/v1/projects/{project}/analyses")
def analyses(project:str,scan_id:str|None=None,finding_id:str|None=None,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user); q="select id,scan_id,finding_id,provider,model,status,result,usage,error,created_at from ai_analyses where project_id=%s"; args=[project]
    if scan_id: q+=" and scan_id=%s"; args.append(scan_id)
    if finding_id: q+=" and finding_id=%s"; args.append(finding_id)
    q+=" order by created_at desc limit 100"
    with db() as c: rows=c.execute(q,args).fetchall()
    return [{"id":r[0],"scanId":r[1],"findingId":r[2],"provider":r[3],"model":r[4],"status":r[5],"result":r[6],"usage":r[7],"error":r[8],"createdAt":r[9]} for r in rows]

@router.get("/api/v1/projects/{project}/ai/conversations")
def conversations(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c: rows=c.execute("select id,title,created_at,updated_at from ai_conversations where project_id=%s and user_id=%s order by updated_at desc limit 50",(project,u[0])).fetchall()
    return [{"id":r[0],"title":r[1],"createdAt":r[2],"updatedAt":r[3]} for r in rows]

@router.get("/api/v1/projects/{project}/ai/conversations/{conversation_id}/messages")
def conversation_messages(project:str,conversation_id:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        if not c.execute("select 1 from ai_conversations where id=%s and project_id=%s and user_id=%s",(conversation_id,project,u[0])).fetchone(): raise HTTPException(404,"conversation not found")
        rows=c.execute("select id,role,content,provider,model,citations,usage,created_at from ai_chat_messages where conversation_id=%s order by created_at,id",(conversation_id,)).fetchall()
    return [{"id":r[0],"role":r[1],"content":r[2],"provider":r[3],"model":r[4],"citations":r[5],"usage":r[6],"createdAt":r[7]} for r in rows]

@router.post("/api/v1/projects/{project}/ai/chat")
def chat(project:str,payload:ChatIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user); guardrails=guardrails_for(project); provider=project_ai_provider(project)
    safe_question=redact_analysis_value(payload.question.strip(),guardrails["redactPii"])
    if provider in ("cloudflare","groq") and not guardrails["allowHostedAi"]: raise HTTPException(403,"project AI guardrails prohibit hosted providers")
    if provider not in guardrails["allowedProviders"]: raise HTTPException(403,"the selected AI provider is not allowed by project guardrails")
    with db() as c:
        conversation=None
        if payload.conversation_id: conversation=c.execute("select id from ai_conversations where id=%s and project_id=%s and user_id=%s",(payload.conversation_id,project,u[0])).fetchone()
        if payload.conversation_id and not conversation: raise HTTPException(404,"conversation not found")
        conversation_id=conversation[0] if conversation else uuid.uuid4()
        if not conversation: c.execute("insert into ai_conversations(id,project_id,user_id,title) values(%s,%s,%s,%s)",(conversation_id,project,u[0],safe_question[:80]))
        history=c.execute("select role,content from ai_chat_messages where conversation_id=%s order by created_at desc limit 12",(conversation_id,)).fetchall()[::-1]
        finding_rows=c.execute("select id,scanner,rule_id,title,severity,location,evidence from findings where project_id=%s "+("and id=%s " if payload.finding_id else "")+"order by created_at desc limit 10",([project,payload.finding_id] if payload.finding_id else [project])).fetchall()
        latest=c.execute("select result from ai_analyses where project_id=%s and status='COMPLETED' "+("and finding_id=%s " if payload.finding_id else "")+"order by created_at desc limit 1",([project,payload.finding_id] if payload.finding_id else [project])).fetchone()
    findings=[{"id":str(r[0]),"scanner":r[1],"ruleId":r[2],"title":r[3],"severity":r[4],"location":r[5],"evidence":r[6]} for r in finding_rows]
    context=redact_analysis_value({"findings":findings,"latestAnalysis":latest[0] if latest else None},guardrails["redactPii"])
    messages=[{"role":r[0],"content":r[1]} for r in history]+[{"role":"user","content":safe_question}]
    estimated=max(1,len(json.dumps({"messages":messages,"context":context},default=str))//4); remaining=guardrails["monthlyTokenBudget"]-monthly_ai_usage(project)
    if estimated+int(os.getenv("AI_MAX_OUTPUT_TOKENS","2000"))>remaining: raise HTTPException(429,f"AI request would exceed the project monthly token budget; {max(0,remaining)} token(s) remain")
    try: answer,usage,model=run_security_chat(provider,messages,context)
    except Exception: raise HTTPException(502,"AI chat failed; please retry later")
    citations=[{"findingId":str(r[0])} for r in finding_rows]
    with db() as c:
        user_message=uuid.uuid4(); assistant_message=uuid.uuid4()
        c.execute("insert into ai_chat_messages(id,conversation_id,role,content) values(%s,%s,'user',%s)",(user_message,conversation_id,safe_question))
        c.execute("insert into ai_chat_messages(id,conversation_id,role,content,provider,model,citations,usage) values(%s,%s,'assistant',%s,%s,%s,%s,%s)",(assistant_message,conversation_id,answer,provider,model,json.dumps(citations),json.dumps(usage)))
        c.execute("update ai_conversations set updated_at=now() where id=%s",(conversation_id,))
    audit(project,u,"AI_CHAT_MESSAGE","ai_conversation",conversation_id,{"provider":provider,"findingId":payload.finding_id})
    return {"conversationId":conversation_id,"provider":provider,"model":model,"answer":answer,"citations":citations,"usage":usage}

@router.post("/api/internal/ai/projects/{project}/scans/{scan_id}",status_code=201)
def internal_scan_analysis(project:str,scan_id:str,authorization:str|None=Header(None)):
    _require_internal_token(authorization)
    with db() as c: requester=c.execute("select u.id,u.email,u.display_name from project_members m join users u on u.id=m.user_id where m.project_id=%s order by case m.role when 'OWNER' then 0 else 1 end limit 1",(project,)).fetchone()
    if not requester: raise HTTPException(404,"project has no analysis requester")
    return create_analysis(project,requester,scan_id=scan_id)

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
