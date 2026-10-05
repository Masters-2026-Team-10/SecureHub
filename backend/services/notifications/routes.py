"""HTTP routes owned by the notifications service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import os

from fastapi import APIRouter, Header, HTTPException
from securehub.legacy_app import PreferenceIn, db, membership

SERVICE = 'notifications'
router = APIRouter()
@router.get("/api/v1/projects/{project}/notifications")
def list_notifications(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        pref=c.execute("select in_app,telegram,scan_completed,high_findings from notification_preferences where project_id=%s and user_id=%s",(project,u[0])).fetchone()
        rows=c.execute("select id,kind,title,body,link,read_at,created_at from notifications where project_id=%s and user_id=%s order by created_at desc limit 100",(project,u[0])).fetchall()
    return {"preferences":{"inApp":pref[0],"telegram":pref[1],"scanCompleted":pref[2],"highFindings":pref[3]} if pref else {"inApp":True,"telegram":False,"scanCompleted":True,"highFindings":True},"notifications":[{"id":r[0],"kind":r[1],"title":r[2],"body":r[3],"link":r[4],"readAt":r[5],"createdAt":r[6]} for r in rows]}

@router.patch("/api/v1/projects/{project}/notifications/{notification_id}")
def read_notification(project:str,notification_id:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        row=c.execute("update notifications set read_at=coalesce(read_at,now()) where id=%s and project_id=%s and user_id=%s returning read_at",(notification_id,project,u[0])).fetchone()
        if not row: raise HTTPException(404,"notification not found")
    return {"readAt":row[0]}

@router.post("/api/v1/projects/{project}/notifications/read-all")
def read_all_notifications(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        result=c.execute("update notifications set read_at=now() where project_id=%s and user_id=%s and read_at is null",(project,u[0]))
    return {"updated":result.rowcount}

@router.put("/api/v1/projects/{project}/notification-preferences")
def preferences(project:str,payload:PreferenceIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    if payload.telegram and not os.getenv("TELEGRAM_BOT_TOKEN"): raise HTTPException(400,"Telegram is not configured")
    if payload.telegram:
        with db() as c: linked=c.execute("select 1 from telegram_connections where user_id=%s",(u[0],)).fetchone()
        if not linked: raise HTTPException(400,"connect your Telegram account before enabling delivery")
    with db() as c: c.execute("insert into notification_preferences(project_id,user_id,in_app,telegram,scan_completed,high_findings) values(%s,%s,%s,%s,%s,%s) on conflict(project_id,user_id) do update set in_app=excluded.in_app,telegram=excluded.telegram,scan_completed=excluded.scan_completed,high_findings=excluded.high_findings,updated_at=now()",(project,u[0],payload.in_app,payload.telegram,payload.scan_completed,payload.high_findings))
    return {"saved":True}

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
