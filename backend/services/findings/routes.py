"""HTTP routes owned by the findings service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

from fastapi import APIRouter, Header
from securehub.models import CommentIn, FindingUpdateIn

from findings_service import (
    add_comment,
    governance as get_governance,
    list_findings,
    project_insights as get_project_insights,
    update_finding as update_finding_record,
)

SERVICE = 'findings'
router = APIRouter()
@router.get("/api/v1/projects/{project}/findings")
def findings(project:str,x_demo_user:str|None=Header(None),severity:str|None=None,limit:int=50,offset:int=0):
    return list_findings(project,x_demo_user,severity,limit,offset)

@router.get("/api/v1/projects/{project}/insights")
def project_insights(project:str,x_demo_user:str|None=Header(None)):
    return get_project_insights(project,x_demo_user)

@router.get("/api/v1/projects/{project}/governance")
def governance(project:str,x_demo_user:str|None=Header(None)):
    return get_governance(project,x_demo_user)

@router.patch("/api/v1/projects/{project}/findings/{finding}")
def update_finding(project:str,finding:str,payload:FindingUpdateIn,x_demo_user:str|None=Header(None)):
    return update_finding_record(project,finding,payload,x_demo_user)

@router.post("/api/v1/projects/{project}/findings/{finding}/comments",status_code=201)
def comment(project:str,finding:str,payload:CommentIn,x_demo_user:str|None=Header(None)):
    return add_comment(project,finding,payload,x_demo_user)

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
