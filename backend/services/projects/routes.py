"""HTTP routes owned by the projects service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import hashlib
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import httpx
import psycopg
from fastapi import APIRouter, Header, HTTPException, Response
from securehub.legacy_app import (
    AUTH_PROVIDER,
    InviteIn,
    ProjectIn,
    RepositoryIn,
    RoleIn,
    SecurityDocumentIn,
    actor,
    configured_ai_providers,
    db,
    fetch_security_document,
    is_platform_admin,
    membership,
    password_hash,
    project_ai_provider,
    require_platform_admin,
)

SERVICE = 'projects'
router = APIRouter()
@router.get("/api/v1/projects")
def projects(x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user)
    with db() as c: rows=c.execute("select p.id,p.name,m.role from projects p join project_members m on p.id=m.project_id where m.user_id=%s",(u[0],)).fetchall()
    return [{"id":r[0],"name":r[1],"role":r[2]} for r in rows]

@router.post("/api/v1/projects",status_code=201)
def create_project(payload:ProjectIn,x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user); pid=uuid.uuid4()
    with db() as c:
        c.execute("insert into projects(id,name) values(%s,%s)",(pid,payload.name.strip()))
        c.execute("insert into project_members(project_id,user_id,role) values(%s,%s,'OWNER')",(pid,u[0]))
        c.execute("insert into notification_preferences(project_id,user_id) values(%s,%s)",(pid,u[0]))
    return {"id":pid,"name":payload.name.strip(),"role":"OWNER"}

@router.get("/api/v1/projects/{project}/dashboard")
def dashboard(project:str,x_demo_user:str|None=Header(None)):
    _,role=membership(project,x_demo_user)
    with db() as c:
        scans=c.execute("select count(*) from scan_requests where project_id=%s",(project,)).fetchone()[0]
        counts=dict(c.execute("select severity,count(*) from findings where project_id=%s group by severity",(project,)).fetchall())
    return {"role":role,"scanCount":scans,"severityCounts":counts,"limitations":["DAST baseline coverage is discovery-dependent","Demo AI is deterministic and not a model evaluation"]}

@router.get("/api/v1/projects/{project}/members")
def members(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c:
        rows=c.execute("select u.id,u.email,u.display_name,m.role from project_members m join users u on u.id=m.user_id where m.project_id=%s order by u.email",(project,)).fetchall()
        invites=c.execute("select id,email,role,expires_at,accepted_at,created_at from invitations where project_id=%s order by created_at desc limit 100",(project,)).fetchall()
    return {"members":[{"id":r[0],"email":r[1],"displayName":r[2],"role":r[3]} for r in rows],"invitations":[{"id":r[0],"email":r[1],"role":r[2],"expiresAt":r[3],"acceptedAt":r[4],"createdAt":r[5]} for r in invites]}

@router.post("/api/v1/projects/{project}/invitations",status_code=201)
def invite(project:str,payload:InviteIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    token=secrets.token_urlsafe(32); token_hash=hashlib.sha256(token.encode()).hexdigest(); expires=datetime.now(timezone.utc)+timedelta(days=7)
    temporary_password=None
    with db() as c:
        iid=uuid.uuid4(); invited=c.execute("select id from users where email=%s",(payload.email.lower(),)).fetchone()
        if not invited and AUTH_PROVIDER=="database":
            temporary_password=secrets.token_urlsafe(12); user_id=uuid.uuid4()
            c.execute("insert into users(id,email,display_name,password_hash) values(%s,%s,%s,%s)",(user_id,payload.email.lower(),payload.email.split("@")[0],password_hash(temporary_password)))
            invited=(user_id,)
        accepted=datetime.now(timezone.utc) if invited and AUTH_PROVIDER in ("database","demo") else None
        c.execute("insert into invitations(id,project_id,email,role,token_hash,invited_by,expires_at,accepted_at) values(%s,%s,%s,%s,%s,%s,%s,%s)",(iid,project,payload.email.lower(),payload.role,token_hash,u[0],expires,accepted))
        if accepted:
            c.execute("insert into project_members(project_id,user_id,role) values(%s,%s,%s) on conflict(project_id,user_id) do update set role=excluded.role",(project,invited[0],payload.role))
            c.execute("insert into notification_preferences(project_id,user_id) values(%s,%s) on conflict do nothing",(project,invited[0]))
    return {"id":iid,"expiresAt":expires,"accepted":bool(accepted),"temporaryPassword":temporary_password,"acceptanceToken":None if accepted else token,"warning":"Share a temporary password securely and require the user to change it outside this baseline. OIDC invitations require delivery/acceptance integration."}

@router.delete("/api/v1/projects/{project}/members/{user_id}",status_code=204)
def remove_member(project:str,user_id:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u[0])==user_id: raise HTTPException(400,"owners cannot remove themselves")
    with db() as c:
        row=c.execute("delete from project_members where project_id=%s and user_id=%s returning user_id",(project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
        c.execute("update notification_preferences set telegram=false where project_id=%s and user_id=%s",(project,user_id))
        c.execute("update telegram_deliveries d set status='FAILED',attempts=5,last_error='project access revoked' from notifications n where d.notification_id=n.id and n.project_id=%s and d.user_id=%s and d.status in ('PENDING','FAILED','SENDING')",(project,user_id))
    return Response(status_code=204)

@router.put("/api/v1/projects/{project}/members/{user_id}")
def change_role(project:str,user_id:str,payload:RoleIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u[0])==user_id and payload.role!="OWNER": raise HTTPException(400,"owners cannot demote themselves")
    with db() as c:
        row=c.execute("update project_members set role=%s where project_id=%s and user_id=%s returning user_id",(payload.role,project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
    return {"saved":True}

@router.get("/api/v1/projects/{project}/repositories")
def repositories(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select id,name,clone_url,default_branch,provider,approved,created_at from repositories where project_id=%s order by created_at desc",(project,)).fetchall()
    return [{"id":r[0],"name":r[1],"cloneUrl":r[2],"defaultBranch":r[3],"provider":r[4],"approved":r[5],"createdAt":r[6]} for r in rows]

@router.post("/api/v1/projects/{project}/repositories",status_code=201)
def add_repository(project:str,payload:RepositoryIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    parsed=urlparse(payload.clone_url)
    if parsed.scheme!="https" or parsed.hostname not in ("github.com","www.github.com") or not parsed.path.endswith(".git"): raise HTTPException(400,"local public-repository mode accepts only HTTPS github.com URLs ending in .git")
    if not re.fullmatch(r"[A-Za-z0-9._/-]+",payload.default_branch): raise HTTPException(400,"invalid branch name")
    rid=uuid.uuid4()
    try:
        with db() as c: c.execute("insert into repositories(id,project_id,name,clone_url,default_branch,created_by) values(%s,%s,%s,%s,%s,%s)",(rid,project,payload.name.strip(),payload.clone_url,payload.default_branch,u[0]))
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"repository is already connected to this project")
    return {"id":rid,"name":payload.name.strip(),"cloneUrl":payload.clone_url,"defaultBranch":payload.default_branch,"provider":"GITHUB_PUBLIC","approved":True}

@router.get("/api/v1/projects/{project}/security-documents")
def security_documents(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select p.id,p.title,p.url,p.content_type,p.content_sha256,p.fetched_at,p.created_at from security_documents p where p.project_id=%s and not exists(select 1 from global_security_documents g where g.content_sha256=p.content_sha256 or lower(trim(trailing '/' from g.url))=lower(trim(trailing '/' from p.url))) order by p.created_at desc",(project,)).fetchall()
    return [{"id":r[0],"title":r[1],"url":r[2],"contentType":r[3],"sha256":r[4],"fetchedAt":r[5],"createdAt":r[6]} for r in rows]

@router.get("/api/v1/security-documents")
def global_security_documents(x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user)
    with db() as c: rows=c.execute("select id,title,url,content_type,content_sha256,fetched_at,created_at from global_security_documents order by created_at desc").fetchall()
    return {"canManage":is_platform_admin(u),"documents":[{"id":r[0],"scope":"global","title":r[1],"url":r[2],"contentType":r[3],"sha256":r[4],"fetchedAt":r[5],"createdAt":r[6]} for r in rows]}

@router.post("/api/v1/security-documents",status_code=201)
def add_global_security_document(payload:SecurityDocumentIn,x_demo_user:str|None=Header(None)):
    u=require_platform_admin(x_demo_user)
    with db() as c: count=c.execute("select count(*) from global_security_documents").fetchone()[0]
    if count>=5: raise HTTPException(409,"the global reference library can have at most 5 documents")
    try: final_url,content_type,text_content,digest=fetch_security_document(payload.url)
    except HTTPException: raise
    except httpx.HTTPError: raise HTTPException(422,"security document could not be fetched")
    except Exception: raise HTTPException(422,"security document could not be parsed")
    did=uuid.uuid4()
    try:
        with db() as c:
            c.execute("insert into global_security_documents(id,title,url,content_type,content_text,content_sha256,created_by) values(%s,%s,%s,%s,%s,%s,%s)",(did,payload.title.strip(),final_url,content_type,text_content,digest,u[0]))
            c.execute("delete from security_documents where content_sha256=%s or lower(trim(trailing '/' from url))=lower(trim(trailing '/' from %s))",(digest,final_url))
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this document is already in the global reference library")
    return {"id":did,"scope":"global","title":payload.title.strip(),"url":final_url,"contentType":content_type,"sha256":digest,"characters":len(text_content)}

@router.delete("/api/v1/security-documents/{document_id}",status_code=204)
def delete_global_security_document(document_id:str,x_demo_user:str|None=Header(None)):
    require_platform_admin(x_demo_user)
    with db() as c:
        row=c.execute("delete from global_security_documents where id=%s returning id",(document_id,)).fetchone()
        if not row: raise HTTPException(404,"global security document not found")
    return Response(status_code=204)

@router.post("/api/v1/projects/{project}/security-documents",status_code=201)
def add_security_document(project:str,payload:SecurityDocumentIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    with db() as c: count=c.execute("select count(*) from security_documents where project_id=%s",(project,)).fetchone()[0]
    if count>=10: raise HTTPException(409,"a project can have at most 10 security reference documents")
    try: final_url,content_type,text_content,digest=fetch_security_document(payload.url)
    except HTTPException: raise
    except httpx.HTTPError: raise HTTPException(422,"security document could not be fetched")
    except Exception: raise HTTPException(422,"security document could not be parsed")
    did=uuid.uuid4()
    with db() as c:
        if c.execute("select 1 from global_security_documents where content_sha256=%s or lower(trim(trailing '/' from url))=lower(trim(trailing '/' from %s))",(digest,final_url)).fetchone(): raise HTTPException(409,"this reference already exists globally; the global document applies to this project")
    try:
        with db() as c: c.execute("insert into security_documents(id,project_id,title,url,content_type,content_text,content_sha256,created_by) values(%s,%s,%s,%s,%s,%s,%s,%s)",(did,project,payload.title.strip(),final_url,content_type,text_content,digest,u[0]))
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this security document is already registered for the project")
    return {"id":did,"title":payload.title.strip(),"url":final_url,"contentType":content_type,"sha256":digest,"characters":len(text_content)}

@router.delete("/api/v1/projects/{project}/security-documents/{document_id}",status_code=204)
def delete_security_document(project:str,document_id:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True)
    with db() as c:
        row=c.execute("delete from security_documents where id=%s and project_id=%s returning id",(document_id,project)).fetchone()
        if not row: raise HTTPException(404,"security document not found")
    return Response(status_code=204)

@router.get("/api/v1/projects/{project}/integrations")
def integrations(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    def configured(name): return bool(os.getenv(name))
    return [{"id":"github","name":"GitHub App","configured":configured("GITHUB_APP_ID") and configured("GITHUB_PRIVATE_KEY"),"mode":"live"},
            {"id":"google","name":"Google OIDC","configured":configured("GOOGLE_CLIENT_ID") and configured("GOOGLE_CLIENT_SECRET"),"mode":"live"},
            {"id":"microsoft","name":"Microsoft OIDC","configured":configured("MICROSOFT_CLIENT_ID") and configured("MICROSOFT_CLIENT_SECRET"),"mode":"live"},
            {"id":"ai","name":"AI provider","configured":configured_ai_providers().get(project_ai_provider(project),False),"mode":project_ai_provider(project)},
            {"id":"telegram","name":"Telegram bot","configured":configured("TELEGRAM_BOT_TOKEN"),"mode":"live"},
            {"id":"storage","name":"S3-compatible evidence","configured":configured("S3_ENDPOINT"),"mode":"local" if os.getenv("SECUREHUB_ENV")=="local" else "live"}]

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
