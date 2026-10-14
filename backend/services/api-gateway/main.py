import os
import httpx
from fastapi import FastAPI, Request, Response
from securehub.routing import owner as shared_owner
from securehub.observability import install_observability

app=FastAPI(title="SecureHub API Gateway",version="1.0.0")
install_observability(app)
SERVICES={
    "authentication":os.getenv("AUTHENTICATION_SERVICE_URL",os.getenv("IDENTITY_SERVICE_URL","http://authentication:8000")),
    "projects":os.getenv("PROJECTS_SERVICE_URL","http://projects:8000"),
    "scans":os.getenv("SCANS_SERVICE_URL","http://scans:8000"),
    "findings":os.getenv("FINDINGS_SERVICE_URL","http://findings:8000"),
    "ai-analysis":os.getenv("AI_SERVICE_URL","http://ai-analysis:8000"),
    "notifications":os.getenv("NOTIFICATIONS_SERVICE_URL","http://notifications:8000"),
    "telegram":os.getenv("TELEGRAM_SERVICE_URL","http://telegram:8000"),
}

def owner(path):
    return shared_owner(path)

def add_session_header(headers,session):
    result=dict(headers)
    if not session:
        auth=next((v for k,v in result.items() if k.lower()=="authorization"),"")
        if auth.lower().startswith("bearer "): session=auth[7:].strip()
    if session and "x-demo-user" not in {k.lower() for k in result}: result["x-demo-user"]=session
    return result

@app.get("/health")
def health(): return {"status":"ok","service":"api-gateway"}

@app.get("/ready")
async def ready():
    async with httpx.AsyncClient(timeout=3) as client:
        states={name:(await client.get(url+"/health")).status_code==200 for name,url in SERVICES.items()}
    return {"status":"ok" if all(states.values()) else "degraded","services":states}

@app.api_route("/api/{path:path}",methods=["GET","POST","PUT","PATCH","DELETE","OPTIONS"])
async def proxy(path:str,request:Request):
    full_path="/api/"+path; service=owner(full_path); target=SERVICES[service]+full_path
    headers={k:v for k,v in request.headers.items() if k.lower() not in {"host","content-length","connection"}}
    headers=add_session_header(headers,request.cookies.get("securehub_session"))
    try:
        async with httpx.AsyncClient(timeout=390) as client:
            upstream=await client.request(request.method,target,params=request.query_params,content=await request.body(),headers=headers)
    except httpx.RequestError:
        return Response(content='{"detail":"upstream service unavailable"}',status_code=503,media_type="application/json")
    response_headers={k:v for k,v in upstream.headers.items() if k.lower() not in {"content-length","transfer-encoding","connection","content-encoding"}}
    return Response(content=upstream.content,status_code=upstream.status_code,headers=response_headers,media_type=upstream.headers.get("content-type"))
