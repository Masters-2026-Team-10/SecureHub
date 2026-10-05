"""HTTP routes owned by the authentication service.

The compatibility runtime supplies shared primitives during this incremental
migration. These handlers are now registered only in this service process.
"""

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException, Response
from securehub.legacy_app import AUTH_PROVIDER, LoginIn, actor, db, password_hash, password_valid

SERVICE = 'authentication'
router = APIRouter()


def initialize_local_passwords() -> None:
    """Initialize the seeded local accounts without replacing existing passwords."""

    if AUTH_PROVIDER != "database":
        return
    password = os.getenv("LOCAL_DEMO_PASSWORD")
    if not password or password == "generated-by-setup":
        raise RuntimeError("LOCAL_DEMO_PASSWORD must be configured for database authentication")
    encoded = password_hash(password)
    with db() as connection:
        connection.execute(
            "update users set password_hash=%s "
            "where email in ('owner@demo.local','editor@demo.local','viewer@demo.local') "
            "and password_hash is null",
            (encoded,),
        )


@router.get("/api/v1/auth/config")
def auth_config(): return {"provider":AUTH_PROVIDER,"databaseLogin":AUTH_PROVIDER=="database","oktaLogin":AUTH_PROVIDER=="okta"}

@router.post("/api/v1/auth/login")
def login(payload:LoginIn,response:Response):
    if AUTH_PROVIDER!="database": raise HTTPException(409,f"password login is disabled; configured provider is {AUTH_PROVIDER}")
    with db() as c: row=c.execute("select id,email,display_name,password_hash from users where lower(email)=lower(%s)",(payload.email.strip(),)).fetchone()
    if not row or not row[3] or not password_valid(payload.password,row[3]): raise HTTPException(401,"invalid email or password")
    token=secrets.token_urlsafe(48); token_hash=hashlib.sha256(token.encode()).hexdigest(); expires=datetime.now(timezone.utc)+timedelta(hours=int(os.getenv("SESSION_HOURS","12")))
    with db() as c:
        c.execute("delete from auth_sessions where expires_at<=now()")
        c.execute("insert into auth_sessions(user_id,token_hash,expires_at) values(%s,%s,%s)",(row[0],token_hash,expires))
    response.set_cookie("securehub_session",token,httponly=True,secure=os.getenv("SECUREHUB_ENV","local").lower()=="production",samesite="lax",max_age=int(os.getenv("SESSION_HOURS","12"))*3600,path="/")
    return {"token":token,"expiresAt":expires,"user":{"id":row[0],"email":row[1],"displayName":row[2]}}

@router.post("/api/v1/auth/logout",status_code=204)
def logout(response:Response,x_demo_user:str|None=Header(None)):
    if x_demo_user:
        with db() as c: c.execute("delete from auth_sessions where token_hash=%s",(hashlib.sha256(x_demo_user.encode()).hexdigest(),))
    response.delete_cookie("securehub_session",path="/")
    response.status_code=204
    return response

@router.get("/api/v1/auth/me")
def me(x_demo_user:str|None=Header(None)):
    u=actor(x_demo_user); return {"id":u[0],"email":u[1],"displayName":u[2],"provider":AUTH_PROVIDER}

def register_routes(app):
    """Register this domain's routes on the service application."""
    app.include_router(router)
    app.add_event_handler("startup", initialize_local_passwords)
