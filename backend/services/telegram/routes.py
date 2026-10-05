"""HTTP routes owned by the telegram service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import hashlib
import os
import secrets

from fastapi import APIRouter, Header, HTTPException, Response
from securehub.legacy_app import db, membership, telegram_call, telegram_process

SERVICE = 'telegram'
router = APIRouter()
@router.get("/api/v1/projects/{project}/telegram")
def telegram_status(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c: row=c.execute("select username,linked_at from telegram_connections where user_id=%s",(u[0],)).fetchone()
    return {"configured":bool(os.getenv("TELEGRAM_BOT_TOKEN")),"connected":bool(row),"username":row[0] if row else None,"linkedAt":row[1] if row else None}

@router.post("/api/v1/projects/{project}/telegram/link")
def telegram_link(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    if not os.getenv("TELEGRAM_BOT_TOKEN"): raise HTTPException(503,"Telegram bot is not configured by the administrator")
    bot_username=os.getenv("TELEGRAM_BOT_USERNAME")
    if not bot_username:
        try: bot_username=telegram_call("getMe").get("username")
        except Exception: raise HTTPException(502,"Telegram bot credentials could not be verified")
    raw=secrets.token_urlsafe(32); token_hash=hashlib.sha256(raw.encode()).hexdigest()
    with db() as c:
        c.execute("delete from telegram_link_tokens where user_id=%s or expires_at<=now()",(u[0],))
        c.execute("insert into telegram_link_tokens(token_hash,user_id,expires_at) values(%s,%s,now()+interval '10 minutes')",(token_hash,u[0]))
    return {"url":f"https://t.me/{bot_username}?start={raw}","expiresInSeconds":600}

@router.delete("/api/v1/projects/{project}/telegram",status_code=204)
def telegram_disconnect(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        c.execute("delete from telegram_connections where user_id=%s",(u[0],)); c.execute("update notification_preferences set telegram=false where user_id=%s",(u[0],))
    return Response(status_code=204)

@router.post("/api/v1/telegram/webhook",status_code=204)
def telegram_webhook(payload:dict,x_telegram_bot_api_secret_token:str|None=Header(None)):
    expected=os.getenv("TELEGRAM_WEBHOOK_SECRET")
    if os.getenv("TELEGRAM_MODE","polling")!="webhook" or not expected or not secrets.compare_digest(x_telegram_bot_api_secret_token or "",expected): raise HTTPException(403,"invalid Telegram webhook")
    telegram_process(payload); return Response(status_code=204)

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
