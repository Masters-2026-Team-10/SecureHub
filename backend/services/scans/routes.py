"""HTTP routes owned by the scans service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import os
import secrets
import uuid

import psycopg
from fastapi import APIRouter, BackgroundTasks, Header, HTTPException
from securehub.models import ScanIn, ScanProfileIn, TelegramScanIn

from scans_service import (
    db,
    execute_scan,
    is_local_dast_fixture,
    membership,
    profile_next,
    queue_profile_scan,
    scan_profile_json,
    scanner_registry,
    validate_scan_profile,
    queue_telegram_repository_scan,
    scan_runtime,
    start_scans_runtime,
    stop_scans_runtime,
)

SERVICE = 'scans'
router = APIRouter()


def _require_internal_token(authorization: str | None) -> None:
    """Authenticate service-to-service scan requests."""

    expected = os.getenv("INTERNAL_TOKEN")
    if not expected or not secrets.compare_digest(authorization or "", "Bearer " + expected):
        raise HTTPException(403, "invalid internal service credential")


@router.post("/api/internal/scans/projects/{project}/telegram", status_code=202)
def internal_telegram_scan(
    project: str,
    payload: TelegramScanIn,
    authorization: str | None = Header(None),
):
    _require_internal_token(authorization)
    return queue_telegram_repository_scan(project, payload)


@router.get("/api/v1/projects/{project}/scan-types")
def scan_types(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    return [{**value,"configured":bool(os.getenv(value["workerUrlEnv"]))} for value in scanner_registry().values()]

@router.get("/api/v1/projects/{project}/scan-profiles")
def scan_profiles(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select p.id,p.scan_type,p.name,p.repository_id,p.target_url,p.frequency,p.schedule_hour,p.schedule_day,p.enabled,p.authorization_confirmed,p.next_run_at,p.updated_at,r.name from scan_profiles p left join repositories r on r.id=p.repository_id where p.project_id=%s order by p.scan_type,p.name",(project,)).fetchall()
    return [scan_profile_json(r) for r in rows]

@router.post("/api/v1/projects/{project}/scan-profiles",status_code=201)
def add_scan_profile(project:str,payload:ScanProfileIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True); rid,url=validate_scan_profile(project,payload); pid=uuid.uuid4(); nxt=profile_next(payload)
    try:
        with db() as c: row=c.execute("insert into scan_profiles(id,project_id,scan_type,name,repository_id,target_url,frequency,schedule_hour,schedule_day,enabled,authorization_confirmed,next_run_at,created_by) values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) returning id,scan_type,name,repository_id,target_url,frequency,schedule_hour,schedule_day,enabled,authorization_confirmed,next_run_at,updated_at",(pid,project,payload.scan_type,payload.name.strip(),rid,url,payload.frequency,payload.schedule_hour,payload.schedule_day,payload.enabled,payload.authorization_confirmed,nxt,u[0])).fetchone()
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this source already has a scan configuration in the project")
    return scan_profile_json((*row,None))

@router.put("/api/v1/projects/{project}/scan-profiles/{profile_id}")
def update_scan_profile(project:str,profile_id:str,payload:ScanProfileIn,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True); rid,url=validate_scan_profile(project,payload); nxt=profile_next(payload)
    try:
        with db() as c: row=c.execute("update scan_profiles set scan_type=%s,name=%s,repository_id=%s,target_url=%s,frequency=%s,schedule_hour=%s,schedule_day=%s,enabled=%s,authorization_confirmed=%s,next_run_at=%s,updated_at=now() where id=%s and project_id=%s returning id,scan_type,name,repository_id,target_url,frequency,schedule_hour,schedule_day,enabled,authorization_confirmed,next_run_at,updated_at",(payload.scan_type,payload.name.strip(),rid,url,payload.frequency,payload.schedule_hour,payload.schedule_day,payload.enabled,payload.authorization_confirmed,nxt,profile_id,project)).fetchone()
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this source already has another scan configuration")
    if not row: raise HTTPException(404,"scan configuration not found")
    return scan_profile_json((*row,None))

@router.post("/api/v1/projects/{project}/scan-profiles/{profile_id}/run",status_code=202)
def run_scan_profile(project:str,profile_id:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True); sid=queue_profile_scan(project,profile_id); return {"requestId":sid,"status":"QUEUED"}

@router.post("/api/v1/projects/{project}/scans",status_code=202)
def scan(
    project: str,
    payload: ScanIn,
    # Retained for compatibility with the legacy route signature; ScanRuntime owns dispatch.
    background_tasks: BackgroundTasks,
    x_demo_user: str | None = Header(None),
):
    membership(project,x_demo_user,write=True)
    scanner=scanner_registry().get(payload.target_type)
    if not scanner: raise HTTPException(400,"scan type is not registered")
    if not os.getenv(scanner["workerUrlEnv"]): raise HTTPException(503,"scanner worker is not configured")
    if scanner["targetKind"]=="url" and not is_local_dast_fixture(payload.target):
        with db() as c: authorized=c.execute("select 1 from scan_profiles where project_id=%s and scan_type=%s and target_url=%s and authorization_confirmed=true",(project,payload.target_type,payload.target)).fetchone()
        if not authorized: raise HTTPException(400,"website target is not an authorized project scan configuration")
    repo_url=None; branch="main"
    if scanner["targetKind"]=="repository" and payload.target!="demo/source":
        try: repository_id=uuid.UUID(payload.target)
        except ValueError: raise HTTPException(400,"repository target must be demo/source or a connected repository ID")
        with db() as c: repo=c.execute("select clone_url,default_branch from repositories where id=%s and project_id=%s and approved=true",(repository_id,project)).fetchone()
        if not repo: raise HTTPException(404,"approved repository not found")
        repo_url,branch=repo
    sid=uuid.uuid4()
    with db() as c: c.execute("insert into scan_requests(id,project_id,target_type,target,status) values(%s,%s,%s,%s,'QUEUED')",(sid,project,payload.target_type,payload.target))
    scan_runtime.submit(
        execute_scan,
        sid,
        project,
        payload.target_type,
        payload.target,
        repo_url,
        branch,
        scan_runtime.stop_event,
    )
    return {"requestId":sid,"jobIds":[sid],"status":"QUEUED"}

@router.get("/api/v1/projects/{project}/scans")
def scans(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select s.id,s.target_type,s.target,s.status,s.created_at,s.completed_at,s.failure_reason,count(f.id) from scan_requests s left join findings f on f.scan_id=s.id where s.project_id=%s group by s.id order by s.created_at desc limit 100",(project,)).fetchall()
    return [{"id":r[0],"targetType":r[1],"target":r[2],"status":r[3],"createdAt":r[4],"completedAt":r[5],"failureReason":r[6],"findingCount":r[7]} for r in rows]

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
    app.add_event_handler("startup", start_scans_runtime)
    app.add_event_handler("shutdown", stop_scans_runtime)
