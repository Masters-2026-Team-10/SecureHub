"""HTTP routes owned by the Scans service."""

import os
import secrets
import uuid
from datetime import datetime

import psycopg
from fastapi import APIRouter, Header, HTTPException

from backend.domains.scans.schemas import ScanIn, ScanProfileIn, TelegramScanIn
from backend.domains.scans.scans_service import (
    db,
    delete_scan_profile,
    is_local_dast_fixture,
    membership,
    profile_next,
    queue_profile_scan,
    scan_profile_json,
    scanner_registry,
    scanner_warnings,
    validate_scan_profile,
    queue_telegram_repository_scan,
    start_scans_runtime,
    stop_scans_runtime,
)
from backend.domains.scans.orchestration import accept_result, claim_job, enqueue_scan, heartbeat, request_cancel, scan_attempts
from backend.domains.scans.orchestration import authorize_egress
from backend.domains.scans.credentials import (
    issue_attempt_credential,
    require_attempt_signing_configuration,
    verify_attempt_credential,
)

SERVICE = 'scans'
router = APIRouter()


def _require_internal_token(authorization: str | None) -> None:
    """Authenticate service-to-service scan requests."""

    expected = os.getenv("INTERNAL_TOKEN")
    if not expected or not secrets.compare_digest(authorization or "", "Bearer " + expected):
        raise HTTPException(403, "invalid internal service credential")


def _require_scanner_claim_token(authorization: str | None, scan_type: str) -> None:
    """Allow scanner workers to claim only queued jobs of their scanner type."""

    expected = os.getenv(f"SCANNER_{scan_type}_CLAIM_TOKEN")
    if not expected or not secrets.compare_digest(authorization or "", "Bearer " + expected):
        raise HTTPException(403, "invalid scanner claim credential")


def _attempt_claim(authorization: str | None, job_id: str, attempt_id: str, fencing_token: int) -> dict:
    claims = verify_attempt_credential(authorization)
    if (
        claims["jobId"] != job_id
        or claims["attemptId"] != attempt_id
        or claims["fencingToken"] != fencing_token
    ):
        raise HTTPException(403, "scanner attempt credential does not match this request")
    return claims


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
    return [{**value,"configured":bool(os.getenv("RABBITMQ_URL")) and key in {"SAST","DAST"}} for key,value in scanner_registry().items()]

@router.get("/api/v1/projects/{project}/scan-profiles")
def scan_profiles(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as connection:
        rows = connection.execute(
            "select p.id,p.scan_type,p.name,p.repository_id,p.target_url,p.frequency,p.schedule_hour,"
            "p.schedule_day,p.enabled,p.authorization_confirmed,p.next_run_at,p.updated_at,r.name,"
            "coalesce(p.branch,r.default_branch) "
            "from scan_profiles p left join repositories r on r.id=p.repository_id "
            "where p.project_id=%s order by p.scan_type,p.name",
            (project,),
        ).fetchall()
    return [scan_profile_json(r) for r in rows]

@router.post("/api/v1/projects/{project}/scan-profiles",status_code=201)
def add_scan_profile(project:str,payload:ScanProfileIn,x_demo_user:str|None=Header(None)):
    user, _ = membership(project, x_demo_user, write=True)
    repository_id, url, default_branch = validate_scan_profile(project, payload)
    branch = (payload.branch or default_branch) if repository_id else None
    try:
        with db() as connection:
            row = connection.execute(
                "insert into scan_profiles(id,project_id,scan_type,name,repository_id,target_url,frequency,"
                "schedule_hour,schedule_day,enabled,authorization_confirmed,next_run_at,created_by,branch) "
                "values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) "
                "returning id,scan_type,name,repository_id,target_url,frequency,schedule_hour,schedule_day,"
                "enabled,authorization_confirmed,next_run_at,updated_at,null,branch",
                (uuid.uuid4(), project, payload.scan_type, payload.name.strip(), repository_id, url,
                 payload.frequency, payload.schedule_hour, payload.schedule_day, payload.enabled,
                 payload.authorization_confirmed, profile_next(payload), user[0], branch),
            ).fetchone()
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this source already has a scan configuration in the project")
    return scan_profile_json(row)

@router.put("/api/v1/projects/{project}/scan-profiles/{profile_id}")
def update_scan_profile(project:str,profile_id:str,payload:ScanProfileIn,x_demo_user:str|None=Header(None)):
    membership(project, x_demo_user, write=True)
    repository_id, url, default_branch = validate_scan_profile(project, payload)
    branch = payload.branch if repository_id else None
    try:
        with db() as connection:
            # Branch-less updates such as pause/resume keep the current branch for the same repository.
            row = connection.execute(
                "update scan_profiles set scan_type=%s,name=%s,repository_id=%s,target_url=%s,frequency=%s,"
                "schedule_hour=%s,schedule_day=%s,enabled=%s,authorization_confirmed=%s,next_run_at=%s,"
                "branch=coalesce(%s,case when repository_id=%s then branch end,%s),updated_at=now() "
                "where id=%s and project_id=%s "
                "returning id,scan_type,name,repository_id,target_url,frequency,schedule_hour,schedule_day,"
                "enabled,authorization_confirmed,next_run_at,updated_at,null,branch",
                (payload.scan_type, payload.name.strip(), repository_id, url, payload.frequency,
                 payload.schedule_hour, payload.schedule_day, payload.enabled, payload.authorization_confirmed,
                 profile_next(payload), branch, repository_id, default_branch, profile_id, project),
            ).fetchone()
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"this source already has another scan configuration")
    if not row: raise HTTPException(404,"scan configuration not found")
    return scan_profile_json(row)

@router.delete("/api/v1/projects/{project}/scan-profiles/{profile_id}", status_code=204)
def remove_scan_profile(project:str,profile_id:str,x_demo_user:str|None=Header(None)):
    user,_=membership(project,x_demo_user,write=True)
    delete_scan_profile(project,profile_id,user)

@router.post("/api/v1/projects/{project}/scan-profiles/{profile_id}/run",status_code=202)
def run_scan_profile(project:str,profile_id:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True); sid=queue_profile_scan(project,profile_id); return {"requestId":sid,"status":"QUEUED"}

@router.post("/api/v1/projects/{project}/scans",status_code=202)
def scan(
    project: str,
    payload: ScanIn,
    x_demo_user: str | None = Header(None),
    idempotency_key: str | None = Header(None, alias="Idempotency-Key"),
):
    membership(project,x_demo_user,write=True)
    scanner=scanner_registry().get(payload.target_type)
    if not scanner: raise HTTPException(400,"scan type is not registered")
    if payload.target_type not in {"SAST","DAST"}: raise HTTPException(400,"no RabbitMQ worker queue is configured for this scan type")
    if not os.getenv("RABBITMQ_URL"): raise HTTPException(503,"scanner queue is not configured")
    if idempotency_key and (len(idempotency_key) > 200 or not idempotency_key.strip()):
        raise HTTPException(400,"Idempotency-Key must contain 1 to 200 characters")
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
    snapshot = (
        {"targetKind":"repository","repoUrl":repo_url,"branch":branch,"path":"/fixtures/source"}
        if scanner["targetKind"]=="repository"
        else {"targetKind":"url","target":payload.target}
    )
    with db() as c:
        sid=enqueue_scan(c,project,payload.target_type,payload.target,snapshot,idempotency_key)
        current_status=c.execute("select status from scan_requests where id=%s",(sid,)).fetchone()[0]
        job_id=c.execute("select id from scan_jobs where scan_id=%s",(sid,)).fetchone()[0]
    return {"requestId":sid,"jobIds":[job_id],"status":current_status}

@router.get("/api/v1/projects/{project}/scans")
def scans(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select s.id,s.target_type,s.target,s.status,s.created_at,s.completed_at,s.failure_reason,count(f.id),(select r.normalized_result_json->'warnings' from scan_jobs j join scan_attempt_results r on r.attempt_id=j.current_attempt_id where j.scan_id=s.id) from scan_requests s left join findings f on f.scan_id=s.id where s.project_id=%s group by s.id order by s.created_at desc limit 100",(project,)).fetchall()
    return [{"id":r[0],"targetType":r[1],"target":r[2],"status":r[3],"createdAt":r[4],"completedAt":r[5],"failureReason":r[6],"findingCount":r[7],"scannerWarnings":scanner_warnings(r[8])} for r in rows]

@router.post("/api/v1/projects/{project}/scans/{scan_id}/cancel")
def cancel_scan(project:str,scan_id:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True)
    status=request_cancel(project,scan_id)
    return {"requestId":scan_id,"status":status}

@router.get("/api/v1/projects/{project}/scans/{scan_id}/attempts")
def attempts(project:str,scan_id:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c:
        exists=c.execute("select 1 from scan_requests where id=%s and project_id=%s",(scan_id,project)).fetchone()
    if not exists: raise HTTPException(404,"scan not found")
    return scan_attempts(project,scan_id)

@router.post("/api/internal/scanner-jobs/{job_id}/claim")
def internal_claim(job_id:str,payload:dict[str,str],authorization:str|None=Header(None)):
    try:
        worker_id=str(payload["workerId"])
        scan_type=str(payload["scanType"]).upper()
    except (KeyError,TypeError):
        raise HTTPException(422,"workerId and scanType are required")
    if scan_type not in {"SAST","DAST"} or not worker_id or len(worker_id)>160:
        raise HTTPException(422,"invalid worker claim")
    _require_scanner_claim_token(authorization, scan_type)
    require_attempt_signing_configuration()
    claim = claim_job(job_id,worker_id,scan_type)
    deadline = claim.get("hardDeadlineAt")
    try:
        if isinstance(deadline, datetime):
            expires_at = int(deadline.timestamp())
        elif isinstance(deadline, str):
            expires_at = int(datetime.fromisoformat(deadline.replace("Z", "+00:00")).timestamp())
        else:
            raise ValueError("missing hard deadline")
    except ValueError as exc:
        raise HTTPException(503, "scanner job is missing a hard deadline") from exc
    # Keep a short result-upload window after the hard deadline. The API can
    # retain a stale report for audit, while the proxy separately refuses all
    # egress as soon as the attempt lease/deadline is no longer active.
    expires_at += 300
    claim["egressCredential"] = issue_attempt_credential(
        claim["jobId"], claim["attemptId"], claim["fencingToken"], expires_at
    )
    return claim

@router.post("/api/internal/scanner-jobs/{job_id}/heartbeat")
def internal_heartbeat(job_id:str,payload:dict[str,object],authorization:str|None=Header(None)):
    try:
        attempt_id=str(payload["attemptId"])
        fencing_token=int(payload["fencingToken"])
    except (KeyError,TypeError,ValueError):
        raise HTTPException(422,"attemptId and fencingToken are required")
    _attempt_claim(authorization, job_id, attempt_id, fencing_token)
    return heartbeat(job_id,attempt_id,fencing_token)

@router.post("/api/internal/scanner-jobs/{job_id}/result",status_code=202)
def internal_result(job_id:str,payload:dict[str,object],authorization:str|None=Header(None)):
    try:
        attempt_id=str(payload["attemptId"])
        fencing_token=int(payload["fencingToken"])
        outcome=str(payload["outcome"]).upper()
        normalized=payload["normalizedResult"]
        raw_report=payload["rawReport"]
    except (KeyError,TypeError,ValueError):
        raise HTTPException(422,"attempt, outcome, rawReport, and normalizedResult are required")
    _attempt_claim(authorization, job_id, attempt_id, fencing_token)
    if not isinstance(normalized,dict) or not isinstance(raw_report,dict):
        raise HTTPException(422,"rawReport and normalizedResult must be JSON objects")
    return accept_result(job_id,attempt_id,fencing_token,outcome,normalized,raw_report,str(payload.get("failureCode") or "")[:120] or None)


@router.post("/api/internal/scanner-egress/authorize")
def internal_scanner_egress_authorize(
    payload: dict[str, object],
    authorization: str | None = Header(None),
):
    """Revalidate each proxy destination against the live job and scan target."""

    claims = verify_attempt_credential(authorization)
    try:
        hostname = str(payload["hostname"])
        port = int(payload["port"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(422, "hostname and port are required")
    authorize_egress(
        claims["jobId"], claims["attemptId"], claims["fencingToken"], hostname, port
    )
    return {"allowed": True}

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
