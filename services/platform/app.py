import os, uuid, json, hashlib, secrets, re
from urllib.parse import urlparse
from datetime import datetime, timezone, timedelta
from fastapi import FastAPI, Header, HTTPException, Response, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import psycopg
import httpx

SERVICE=os.getenv("SERVICE_NAME","platform")
DEMO=os.getenv("DEMO_AUTH_ENABLED","false").lower()=="true"
if os.getenv("SECUREHUB_ENV")=="production" and DEMO: raise RuntimeError("Production profile rejects demo authentication")
app=FastAPI(title=f"SecureHub {SERVICE}",version="0.1.0")
app.add_middleware(CORSMiddleware,allow_origins=[os.getenv("PUBLIC_URL","http://localhost:8080")],allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
def db(): return psycopg.connect(os.environ["DATABASE_URL"])
def actor(email):
    if not DEMO: raise HTTPException(401,"OIDC is not configured")
    if not email: raise HTTPException(401,"X-Demo-User required")
    with db() as c:
        row=c.execute("select id,email,display_name from users where email=%s",(email,)).fetchone()
    if not row: raise HTTPException(401,"unknown demo identity")
    return row
def membership(project,email,write=False,owner=False):
    u=actor(email)
    with db() as c: row=c.execute("select role from project_members where project_id=%s and user_id=%s",(project,u[0])).fetchone()
    if not row or (write and row[0]=='VIEWER') or (owner and row[0]!='OWNER'): raise HTTPException(403,"current project membership does not permit this action")
    return u,row[0]
class ScanIn(BaseModel): target_type:str=Field(pattern="^(SAST|DAST)$"); target:str=Field(min_length=1,max_length=500)
class CommentIn(BaseModel): body:str=Field(min_length=1,max_length=4000)
class ChatIn(BaseModel): question:str=Field(min_length=2,max_length=2000); finding_id:str|None=None
class InviteIn(BaseModel): email:str=Field(min_length=3,max_length=320); role:str=Field(pattern="^(OWNER|EDITOR|VIEWER)$")
class PreferenceIn(BaseModel): in_app:bool=True; telegram:bool=False; scan_completed:bool=True; high_findings:bool=True
class ProjectIn(BaseModel): name:str=Field(min_length=2,max_length=120)
class RepositoryIn(BaseModel): name:str=Field(min_length=1,max_length=120); clone_url:str=Field(min_length=10,max_length=500); default_branch:str=Field(default="main",min_length=1,max_length=100)
class RoleIn(BaseModel): role:str=Field(pattern="^(OWNER|EDITOR|VIEWER)$")
def execute_scan(scan_id,project,target_type,target,repo_url=None,branch="main"):
    worker=os.getenv("SEMGREP_WORKER_URL") if target_type=="SAST" else os.getenv("ZAP_WORKER_URL")
    if not worker:
        with db() as c: c.execute("update scan_requests set status='FAILED',completed_at=now() where id=%s",(scan_id,))
        return
    payload=({"repoUrl":repo_url,"branch":branch} if repo_url else {"path":"/fixtures/source"}) if target_type=="SAST" else {"target":target}
    try:
        with db() as c: c.execute("update scan_requests set status='RUNNING' where id=%s",(scan_id,))
        response=httpx.post(worker,json=payload,headers={"Authorization":"Bearer "+os.environ["INTERNAL_TOKEN"]},timeout=360)
        response.raise_for_status(); result=response.json(); outcome=result.get("outcome","FAILED")
        status="SUCCEEDED" if outcome=="SUCCEEDED" else ("INCOMPLETE" if outcome=="INCOMPLETE" else "FAILED")
        with db() as c:
            for finding in result.get("findings",[])[:10000]:
                c.execute("insert into findings(project_id,scan_id,scanner,rule_id,title,severity,location,evidence) values(%s,%s,%s,%s,%s,%s,%s,%s) on conflict(scan_id,scanner,rule_id,location) do nothing",(project,scan_id,result.get("scanner",target_type.lower()),str(finding.get("ruleId","unknown")),str(finding.get("title","Untitled"))[:500],str(finding.get("severity","INFO")).upper(),str(finding.get("location",""))[:1000],json.dumps(finding.get("evidence",{}))))
            c.execute("update scan_requests set status=%s,completed_at=now() where id=%s",(status,scan_id))
            c.execute("insert into notifications(project_id,user_id,kind,title,body,link) select m.project_id,m.user_id,'SCAN_COMPLETED',%s,%s,%s from project_members m left join notification_preferences p on p.project_id=m.project_id and p.user_id=m.user_id where m.project_id=%s and coalesce(p.in_app,true)=true",(f"{target_type} scan {status.lower()}",f"Scanner returned {len(result.get('findings',[]))} finding(s).",f"/scans/{scan_id}",project))
    except Exception as exc:
        with db() as c:
            c.execute("update scan_requests set status='FAILED',completed_at=now() where id=%s",(scan_id,))
            c.execute("insert into notifications(project_id,user_id,kind,title,body,link) select project_id,user_id,'SCAN_FAILED','Scan failed',%s,%s from project_members where project_id=%s",(str(exc)[:500],f"/scans/{scan_id}",project))
@app.get("/health")
def health(): return {"status":"ok","service":SERVICE,"time":datetime.now(timezone.utc).isoformat()}
@app.get("/ready")
def ready():
    with db() as c: c.execute("select 1")
    return {"ready":True}
@app.get("/api/v1/projects")
def projects(x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user)
    with db() as c: rows=c.execute("select p.id,p.name,m.role from projects p join project_members m on p.id=m.project_id where m.user_id=%s",(u[0],)).fetchall()
    return [{"id":r[0],"name":r[1],"role":r[2]} for r in rows]
@app.post("/api/v1/projects",status_code=201)
def create_project(payload:ProjectIn,x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user); pid=uuid.uuid4()
    with db() as c:
        c.execute("insert into projects(id,name) values(%s,%s)",(pid,payload.name.strip()))
        c.execute("insert into project_members(project_id,user_id,role) values(%s,%s,'OWNER')",(pid,u[0]))
        c.execute("insert into notification_preferences(project_id,user_id) values(%s,%s)",(pid,u[0]))
    return {"id":pid,"name":payload.name.strip(),"role":"OWNER"}
@app.get("/api/v1/projects/{project}/dashboard")
def dashboard(project:str,x_demo_user:str|None=Header(None)):
    _,role=membership(project,x_demo_user)
    with db() as c:
        scans=c.execute("select count(*) from scan_requests where project_id=%s",(project,)).fetchone()[0]
        counts=dict(c.execute("select severity,count(*) from findings where project_id=%s group by severity",(project,)).fetchall())
    return {"role":role,"scanCount":scans,"severityCounts":counts,"limitations":["DAST baseline coverage is discovery-dependent","Demo AI is deterministic and not a model evaluation"]}
@app.get("/api/v1/projects/{project}/members")
def members(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c:
        rows=c.execute("select u.id,u.email,u.display_name,m.role from project_members m join users u on u.id=m.user_id where m.project_id=%s order by u.email",(project,)).fetchall()
        invites=c.execute("select id,email,role,expires_at,accepted_at,created_at from invitations where project_id=%s order by created_at desc limit 100",(project,)).fetchall()
    return {"members":[{"id":r[0],"email":r[1],"displayName":r[2],"role":r[3]} for r in rows],"invitations":[{"id":r[0],"email":r[1],"role":r[2],"expiresAt":r[3],"acceptedAt":r[4],"createdAt":r[5]} for r in invites]}
@app.post("/api/v1/projects/{project}/invitations",status_code=201)
def invite(project:str,payload:InviteIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    token=secrets.token_urlsafe(32); token_hash=hashlib.sha256(token.encode()).hexdigest(); expires=datetime.now(timezone.utc)+timedelta(days=7)
    with db() as c:
        iid=uuid.uuid4(); invited=c.execute("select id from users where email=%s",(payload.email.lower(),)).fetchone()
        accepted=datetime.now(timezone.utc) if invited and DEMO else None
        c.execute("insert into invitations(id,project_id,email,role,token_hash,invited_by,expires_at,accepted_at) values(%s,%s,%s,%s,%s,%s,%s,%s)",(iid,project,payload.email.lower(),payload.role,token_hash,u[0],expires,accepted))
        if accepted:
            c.execute("insert into project_members(project_id,user_id,role) values(%s,%s,%s) on conflict(project_id,user_id) do update set role=excluded.role",(project,invited[0],payload.role))
            c.execute("insert into notification_preferences(project_id,user_id) values(%s,%s) on conflict do nothing",(project,invited[0]))
    return {"id":iid,"expiresAt":expires,"accepted":bool(accepted),"demoAcceptanceToken":None if accepted else token,"warning":"Existing demo users are added immediately. Other addresses remain pending because email delivery is not configured."}
@app.delete("/api/v1/projects/{project}/members/{user_id}",status_code=204)
def remove_member(project:str,user_id:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u[0])==user_id: raise HTTPException(400,"owners cannot remove themselves")
    with db() as c:
        row=c.execute("delete from project_members where project_id=%s and user_id=%s returning user_id",(project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
    return Response(status_code=204)
@app.put("/api/v1/projects/{project}/members/{user_id}")
def change_role(project:str,user_id:str,payload:RoleIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,owner=True)
    if str(u[0])==user_id and payload.role!="OWNER": raise HTTPException(400,"owners cannot demote themselves")
    with db() as c:
        row=c.execute("update project_members set role=%s where project_id=%s and user_id=%s returning user_id",(payload.role,project,user_id)).fetchone()
        if not row: raise HTTPException(404,"member not found")
    return {"saved":True}
@app.get("/api/v1/projects/{project}/repositories")
def repositories(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select id,name,clone_url,default_branch,provider,approved,created_at from repositories where project_id=%s order by created_at desc",(project,)).fetchall()
    return [{"id":r[0],"name":r[1],"cloneUrl":r[2],"defaultBranch":r[3],"provider":r[4],"approved":r[5],"createdAt":r[6]} for r in rows]
@app.post("/api/v1/projects/{project}/repositories",status_code=201)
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
@app.get("/api/v1/projects/{project}/integrations")
def integrations(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    def configured(name): return bool(os.getenv(name))
    return [{"id":"github","name":"GitHub App","configured":configured("GITHUB_APP_ID") and configured("GITHUB_PRIVATE_KEY"),"mode":"live"},
            {"id":"google","name":"Google OIDC","configured":configured("GOOGLE_CLIENT_ID") and configured("GOOGLE_CLIENT_SECRET"),"mode":"live"},
            {"id":"microsoft","name":"Microsoft OIDC","configured":configured("MICROSOFT_CLIENT_ID") and configured("MICROSOFT_CLIENT_SECRET"),"mode":"live"},
            {"id":"ai","name":"AI provider","configured":os.getenv("AI_PROVIDER","demo")!="demo" and configured("OPENAI_API_KEY"),"mode":os.getenv("AI_PROVIDER","demo")},
            {"id":"telegram","name":"Telegram bot","configured":configured("TELEGRAM_BOT_TOKEN"),"mode":"live"},
            {"id":"storage","name":"S3-compatible evidence","configured":configured("S3_ENDPOINT"),"mode":"local" if os.getenv("SECUREHUB_ENV")=="local" else "live"}]
@app.get("/api/v1/projects/{project}/notifications")
def list_notifications(project:str,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    with db() as c:
        pref=c.execute("select in_app,telegram,scan_completed,high_findings from notification_preferences where project_id=%s and user_id=%s",(project,u[0])).fetchone()
        rows=c.execute("select id,kind,title,body,link,read_at,created_at from notifications where project_id=%s and user_id=%s order by created_at desc limit 100",(project,u[0])).fetchall()
    return {"preferences":{"inApp":pref[0],"telegram":pref[1],"scanCompleted":pref[2],"highFindings":pref[3]} if pref else {"inApp":True,"telegram":False,"scanCompleted":True,"highFindings":True},"notifications":[{"id":r[0],"kind":r[1],"title":r[2],"body":r[3],"link":r[4],"readAt":r[5],"createdAt":r[6]} for r in rows]}
@app.put("/api/v1/projects/{project}/notification-preferences")
def preferences(project:str,payload:PreferenceIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user)
    if payload.telegram and not os.getenv("TELEGRAM_BOT_TOKEN"): raise HTTPException(400,"Telegram is not configured")
    with db() as c: c.execute("insert into notification_preferences(project_id,user_id,in_app,telegram,scan_completed,high_findings) values(%s,%s,%s,%s,%s,%s) on conflict(project_id,user_id) do update set in_app=excluded.in_app,telegram=excluded.telegram,scan_completed=excluded.scan_completed,high_findings=excluded.high_findings,updated_at=now()",(project,u[0],payload.in_app,payload.telegram,payload.scan_completed,payload.high_findings))
    return {"saved":True}
@app.post("/api/v1/projects/{project}/scans",status_code=202)
def scan(project:str,payload:ScanIn,background_tasks:BackgroundTasks,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user,write=True)
    if payload.target_type=="DAST" and payload.target not in ("http://vulnerable-web:3000",): raise HTTPException(400,"DAST target is not authorized; private, loopback, and arbitrary targets are blocked")
    repo_url=None; branch="main"
    if payload.target_type=="SAST" and payload.target!="demo/source":
        try: repository_id=uuid.UUID(payload.target)
        except ValueError: raise HTTPException(400,"SAST target must be demo/source or a connected repository ID")
        with db() as c: repo=c.execute("select clone_url,default_branch from repositories where id=%s and project_id=%s and approved=true",(repository_id,project)).fetchone()
        if not repo: raise HTTPException(404,"approved repository not found")
        repo_url,branch=repo
    sid=uuid.uuid4()
    with db() as c: c.execute("insert into scan_requests(id,project_id,target_type,target,status) values(%s,%s,%s,%s,'QUEUED')",(sid,project,payload.target_type,payload.target))
    background_tasks.add_task(execute_scan,sid,project,payload.target_type,payload.target,repo_url,branch)
    return {"requestId":sid,"jobIds":[sid],"status":"QUEUED"}
@app.get("/api/v1/projects/{project}/scans")
def scans(project:str,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    with db() as c: rows=c.execute("select id,target_type,target,status,created_at,completed_at from scan_requests where project_id=%s order by created_at desc limit 100",(project,)).fetchall()
    return [{"id":r[0],"targetType":r[1],"target":r[2],"status":r[3],"createdAt":r[4],"completedAt":r[5]} for r in rows]
@app.get("/api/v1/projects/{project}/findings")
def findings(project:str,x_demo_user:str|None=Header(None),severity:str|None=None,limit:int=50,offset:int=0):
    membership(project,x_demo_user); limit=min(max(limit,1),100)
    q="select id,scan_id,scanner,rule_id,title,severity,location,review_state,assignee from findings where project_id=%s"; args=[project]
    if severity: q+=" and severity=%s"; args.append(severity.upper())
    q+=" order by severity,id limit %s offset %s"; args.extend([limit,offset])
    with db() as c: rows=c.execute(q,args).fetchall()
    return [{"id":r[0],"scanId":r[1],"scanner":r[2],"ruleId":r[3],"title":r[4],"severity":r[5],"location":r[6],"reviewState":r[7],"assignee":r[8]} for r in rows]
@app.post("/api/v1/projects/{project}/findings/{finding}/comments",status_code=201)
def comment(project:str,finding:str,payload:CommentIn,x_demo_user:str|None=Header(None)):
    u,_=membership(project,x_demo_user,write=True)
    with db() as c:
        exists=c.execute("select 1 from findings where id=%s and project_id=%s",(finding,project)).fetchone()
        if not exists: raise HTTPException(404,"finding not found")
        cid=uuid.uuid4(); c.execute("insert into comments(id,finding_id,author_id,body) values(%s,%s,%s,%s)",(cid,finding,u[0],payload.body))
    return {"id":cid}
@app.post("/api/v1/projects/{project}/ai/chat")
def chat(project:str,payload:ChatIn,x_demo_user:str|None=Header(None)):
    membership(project,x_demo_user)
    digest=hashlib.sha256((project+payload.question+(payload.finding_id or '')).encode()).hexdigest()[:12]
    return {"provider":"demo","answer":"Demo AI: review the cited scanner evidence, validate reachability, and reproduce safely before prioritizing remediation. Insufficient evidence is available for a stronger conclusion.","citations":([{"findingId":payload.finding_id}] if payload.finding_id else []),"analysisId":digest,"warning":"Deterministic offline provider; not a real model evaluation."}
@app.get("/api/v1/openapi-status")
def status(): return {"service":SERVICE,"contract":"v1","demoAuth":DEMO}
if __name__=="__main__":
    import uvicorn; uvicorn.run(app,host="0.0.0.0",port=int(os.getenv("PORT","8000")))
