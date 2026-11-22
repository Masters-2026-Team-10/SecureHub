"""HTTP routes owned by the Projects service."""

import uuid

import psycopg
from fastapi import APIRouter, Header, HTTPException, Response
from backend.domains.projects.schemas import (
    InviteIn,
    ProjectIn,
    RepositoryBranchIn,
    RepositoryIn,
    RoleIn,
)

from backend.domains.projects.project_service import (
    actor,
    create_invitation,
    db,
    ensure_owner_remains,
    github_default_branch,
    membership,
    require_platform_admin,
    validate_branch_name,
    validate_repository_url,
)
from backend.domains.projects.service_health import service_health

SERVICE = 'projects'
router = APIRouter()
@router.get("/api/v1/projects")
def projects(x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user)
    with db() as c: rows=c.execute("select p.id,p.name,m.role from projects p join project_members m on p.id=m.project_id where m.user_id=%s",(u.id,)).fetchall()
    return [{"id":r.id,"name":r.name,"role":r.role} for r in rows]

@router.post("/api/v1/projects",status_code=201)
def create_project(payload:ProjectIn,x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user); pid=uuid.uuid4()
    with db() as c:
        c.execute("insert into projects(id,name) values(%s,%s)",(pid,payload.name.strip()))
        c.execute("insert into project_members(project_id,user_id,role) values(%s,%s,'OWNER')",(pid,u.id))
        c.execute("insert into notification_preferences(project_id,user_id) values(%s,%s)",(pid,u.id))
    return {"id":pid,"name":payload.name.strip(),"role":"OWNER"}

@router.get("/api/v1/projects/{project}/dashboard")
def dashboard(project: str, x_demo_user: str | None = Header(None)):
    _, role = membership(project, x_demo_user)
    with db() as connection:
        scans = connection.execute(
            "select count(*) as scan_count from scan_requests where project_id=%s",
            (project,),
        ).fetchone().scan_count
        scan_status_counts = dict(
            connection.execute(
                "select status,count(*) from scan_requests "
                "where project_id=%s group by status",
                (project,),
            ).fetchall()
        )
        failed_last_30_days = connection.execute(
            "select count(*) as failed_count from scan_requests where project_id=%s "
            "and status='FAILED' "
            "and coalesce(completed_at,created_at) >= now() - interval '30 days'",
            (project,),
        ).fetchone().failed_count
        severity_counts = dict(
            connection.execute(
                "select severity,count(*) from findings "
                "where project_id=%s group by severity",
                (project,),
            ).fetchall()
        )
    active_scan_count = sum(
        count
        for status, count in scan_status_counts.items()
        if status
        in {
            "QUEUED",
            "RUNNING",
            "RETRY_WAIT",
            "PROCESSING_RESULTS",
            "CANCELLATION_REQUESTED",
        }
    )
    return {
        "role": role,
        "scanCount": scans,
        "scanStatusCounts": scan_status_counts,
        "activeScanCount": active_scan_count,
        "failedScansLast30Days": failed_last_30_days,
        "severityCounts": severity_counts,
        "limitations": ["DAST baseline coverage is discovery-dependent"],
    }

@router.get("/api/v1/projects/{project}/members")
def members(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c:
        rows=c.execute("select u.id,u.email,u.display_name,m.role from project_members m join users u on u.id=m.user_id where m.project_id=%s order by u.email",(project,)).fetchall()
        invites=c.execute("select id,email,role,expires_at,accepted_at,created_at from invitations where project_id=%s order by created_at desc limit 100",(project,)).fetchall()
    return {"members":[{"id":r.id,"email":r.email,"displayName":r.display_name,"role":r.role} for r in rows],"invitations":[{"id":r.id,"email":r.email,"role":r.role,"expiresAt":r.expires_at,"acceptedAt":r.accepted_at,"createdAt":r.created_at} for r in invites]}

@router.post("/api/v1/projects/{project}/invitations",status_code=201)
def invite(project:str,payload:InviteIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    return create_invitation(project, payload, u)

@router.delete("/api/v1/projects/{project}/members/{user_id}",status_code=204)
def remove_member(project:str,user_id:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u.id)==user_id: raise HTTPException(400,"owners cannot remove themselves")
    with db() as c:
        ensure_owner_remains(c,project,user_id,None)
        row=c.execute("delete from project_members where project_id=%s and user_id=%s returning user_id",(project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
        c.execute("update notification_preferences set telegram=false where project_id=%s and user_id=%s",(project,user_id))
        c.execute("update telegram_deliveries d set status='FAILED',attempts=5,last_error='project access revoked' from notifications n where d.notification_id=n.id and n.project_id=%s and d.user_id=%s and d.status in ('PENDING','FAILED','SENDING')",(project,user_id))
    return Response(status_code=204)

@router.put("/api/v1/projects/{project}/members/{user_id}")
def change_role(project:str,user_id:str,payload:RoleIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u.id)==user_id and payload.role!="OWNER": raise HTTPException(400,"owners cannot demote themselves")
    with db() as c:
        ensure_owner_remains(c,project,user_id,payload.role)
        row=c.execute("update project_members set role=%s where project_id=%s and user_id=%s returning user_id",(payload.role,project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
    return {"saved":True}

@router.get("/api/v1/projects/{project}/repositories")
def repositories(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select id,name,clone_url,default_branch,provider,approved,created_at from repositories where project_id=%s order by created_at desc",(project,)).fetchall()
    return [{"id":r.id,"name":r.name,"cloneUrl":r.clone_url,"defaultBranch":r.default_branch,"provider":r.provider,"approved":r.approved,"createdAt":r.created_at} for r in rows]

@router.post("/api/v1/projects/{project}/repositories",status_code=201)
def add_repository(project:str,payload:RepositoryIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    validate_repository_url(payload.clone_url)
    validate_branch_name(payload.default_branch)
    rid=uuid.uuid4()
    try:
        with db() as c: c.execute("insert into repositories(id,project_id,name,clone_url,default_branch,created_by) values(%s,%s,%s,%s,%s,%s)",(rid,project,payload.name.strip(),payload.clone_url,payload.default_branch,u.id))
    except psycopg.errors.UniqueViolation: raise HTTPException(409,"repository is already connected to this project")
    return {"id":rid,"name":payload.name.strip(),"cloneUrl":payload.clone_url,"defaultBranch":payload.default_branch,"provider":"GITHUB_PUBLIC","approved":True}

@router.get("/api/v1/projects/{project}/repositories/default-branch")
def repository_default_branch(project:str,clone_url:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    return {"defaultBranch":github_default_branch(clone_url)}

@router.patch("/api/v1/projects/{project}/repositories/{repository}")
def update_repository(project:str,repository:str,payload:RepositoryBranchIn,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True)
    validate_branch_name(payload.default_branch)
    try: repository_id=uuid.UUID(repository)
    except ValueError: raise HTTPException(404,"repository not found")
    with db() as c: row=c.execute("update repositories set default_branch=%s where id=%s and project_id=%s returning id,name,clone_url,default_branch,provider,approved,created_at",(payload.default_branch,repository_id,project)).fetchone()
    if not row: raise HTTPException(404,"repository not found")
    return {"id":row.id,"name":row.name,"cloneUrl":row.clone_url,"defaultBranch":row.default_branch,"provider":row.provider,"approved":row.approved,"createdAt":row.created_at}

@router.get("/api/v1/platform/service-health")
def platform_service_health(x_demo_user:str|None=Header(None)):
    # Operational detail about the platform is limited to platform administrators.
    require_platform_admin(x_demo_user)
    return service_health()

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
