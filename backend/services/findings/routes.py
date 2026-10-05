"""HTTP routes owned by the findings service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import uuid

from fastapi import APIRouter, Header, HTTPException
from securehub.legacy_app import (
    CommentIn,
    FindingUpdateIn,
    ai_provider_details,
    audit,
    db,
    guardrails_for,
    membership,
)

SERVICE = 'findings'
router = APIRouter()
@router.get("/api/v1/projects/{project}/findings")
def findings(project:str,x_demo_user:str|None=Header(None),severity:str|None=None,limit:int=50,offset:int=0):
    membership(project,x_demo_user); limit=min(max(limit,1),100)
    q="select id,scan_id,scanner,rule_id,title,severity,location,review_state,assignee,evidence from findings where project_id=%s"; args=[project]
    if severity: q+=" and severity=%s"; args.append(severity.upper())
    q+=" order by severity,id limit %s offset %s"; args.extend([limit,offset])
    with db() as c: rows=c.execute(q,args).fetchall()
    return [{"id":r[0],"scanId":r[1],"scanner":r[2],"ruleId":r[3],"title":r[4],"severity":r[5],"location":r[6],"reviewState":r[7],"assignee":r[8],"evidence":r[9]} for r in rows]

@router.get("/api/v1/projects/{project}/insights")
def project_insights(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c:
        counts=c.execute("select count(*),count(*) filter(where review_state='NEEDS_REVIEW'),count(*) filter(where severity in ('CRITICAL','HIGH','ERROR')),avg(extract(epoch from (resolved_at-created_at))/3600) filter(where resolved_at is not null) from findings where project_id=%s",(project,)).fetchone()
        reopened=c.execute("select count(*) from finding_events where project_id=%s and previous_state='ACCEPTED' and new_state='NEEDS_REVIEW'",(project,)).fetchone()[0]
        recurring=c.execute("select rule_id,title,count(distinct scan_id) runs from findings where project_id=%s group by rule_id,title having count(distinct scan_id)>1 order by runs desc limit 10",(project,)).fetchall()
        repo_risk=c.execute("select coalesce(r.name,s.target),count(f.id),count(f.id) filter(where f.severity in ('CRITICAL','HIGH','ERROR')) from scan_requests s left join repositories r on r.id::text=s.target left join findings f on f.scan_id=s.id where s.project_id=%s group by coalesce(r.name,s.target) order by 3 desc,2 desc limit 20",(project,)).fetchall()
    return {"total":counts[0],"needsReview":counts[1],"highPriority":counts[2],"meanTimeToRemediateHours":round(float(counts[3]),1) if counts[3] is not None else None,"reopened":reopened,"recurring":[{"ruleId":r[0],"title":r[1],"scanCount":r[2]} for r in recurring],"sourceRisk":[{"source":r[0],"findings":r[1],"highPriority":r[2]} for r in repo_risk]}

@router.get("/api/v1/projects/{project}/governance")
def governance(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user); details=ai_provider_details(project)
    with db() as c:
        counts=c.execute("select (select count(*) from repositories where project_id=%s),(select count(*) from scan_profiles where project_id=%s),(select count(*) from scan_requests where project_id=%s),(select count(*) from findings where project_id=%s),(select count(*) from ai_analyses where project_id=%s)",(project,project,project,project,project)).fetchone()
        audits=c.execute("select a.id,a.action,a.resource_type,a.resource_id,a.metadata,a.created_at,u.email from audit_logs a left join users u on u.id=a.actor_id where a.project_id=%s order by a.created_at desc limit 100",(project,)).fetchall()
    return {"aiInventory":details,"lineage":{"repositories":counts[0],"scanConfigurations":counts[1],"scans":counts[2],"findings":counts[3],"analyses":counts[4]},"guardrails":guardrails_for(project),"auditLogs":[{"id":r[0],"action":r[1],"resourceType":r[2],"resourceId":r[3],"metadata":r[4],"createdAt":r[5],"actor":r[6]} for r in audits]}

@router.patch("/api/v1/projects/{project}/findings/{finding}")
def update_finding(project:str,finding:str,payload:FindingUpdateIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    if payload.review_state is None and payload.assignee is None: raise HTTPException(400,"provide a review state or assignee")
    assignee=payload.assignee.strip().lower() if payload.assignee else None
    with db() as c:
        previous=c.execute("select review_state from findings where id=%s and project_id=%s",(finding,project)).fetchone()
        if assignee and not c.execute("select 1 from project_members m join users u on u.id=m.user_id where m.project_id=%s and lower(u.email)=%s",(project,assignee)).fetchone(): raise HTTPException(400,"assignee must be a current project member")
        row=c.execute("update findings set review_state=coalesce(%s,review_state),assignee=case when %s::text is null then assignee else %s end,updated_at=now(),resolved_at=case when %s in ('ACCEPTED') then coalesce(resolved_at,now()) when %s='NEEDS_REVIEW' then null else resolved_at end where id=%s and project_id=%s returning id,review_state,assignee",(payload.review_state,payload.assignee,assignee,payload.review_state,payload.review_state,finding,project)).fetchone()
        if not row: raise HTTPException(404,"finding not found")
        if payload.review_state and previous and previous[0]!=payload.review_state: c.execute("insert into finding_events(project_id,finding_id,actor_id,previous_state,new_state) values(%s,%s,%s,%s,%s)",(project,finding,u[0],previous[0],payload.review_state))
    audit(project,u,"FINDING_UPDATED","finding",finding,{"reviewState":payload.review_state,"assignee":assignee})
    return {"id":row[0],"reviewState":row[1],"assignee":row[2]}

@router.post("/api/v1/projects/{project}/findings/{finding}/comments",status_code=201)
def comment(project:str,finding:str,payload:CommentIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    with db() as c:
        exists=c.execute("select 1 from findings where id=%s and project_id=%s",(finding,project)).fetchone()
        if not exists: raise HTTPException(404,"finding not found")
        cid=uuid.uuid4(); c.execute("insert into comments(id,finding_id,author_id,body) values(%s,%s,%s,%s)",(cid,finding,u[0],payload.body))
    return {"id":cid}

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
