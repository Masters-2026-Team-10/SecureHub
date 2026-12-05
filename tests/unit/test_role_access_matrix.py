"""Lock the Owner / Editor / Viewer access matrix in at the HTTP boundary.

Each route runs the real shared role policy against a role chosen by the
request header. A request the policy allows stops with 418 before it reaches
the database, so the test checks authorization only.
"""

from unittest.mock import patch

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.domains.ai_analysis import ai_service
from backend.domains.ai_analysis import routes as ai_routes
from backend.domains.findings import findings_service
from backend.domains.findings import routes as findings_routes
from backend.domains.notifications import notifications_service
from backend.domains.notifications import routes as notifications_routes
from backend.domains.projects import project_service
from backend.domains.projects import routes as projects_routes
from backend.domains.scans import routes as scans_routes
from backend.domains.scans import scans_service
from backend.shared.securehub import security

ALLOWED = 418
ROLES = ("VIEWER", "EDITOR", "OWNER")
RANK = {role: rank for rank, role in enumerate(ROLES)}
BASE = "/api/v1/projects/project-id"
SERVICES = (project_service, scans_service, findings_service, ai_service, notifications_service)

# (method, path, JSON body, lowest role allowed)
MATRIX = [
    # Projects and overview, people
    ("GET", "/dashboard", None, "VIEWER"),
    ("GET", "/members", None, "VIEWER"),
    # Scans: view
    ("GET", "/repositories", None, "VIEWER"),
    ("GET", "/scan-profiles", None, "VIEWER"),
    ("GET", "/scans", None, "VIEWER"),
    # Scans: change, run, cancel, DAST authorization (a scan-profile field)
    ("POST", "/repositories", {"name": "app", "clone_url": "https://github.com/org/app.git"}, "EDITOR"),
    ("PATCH", "/repositories/repo-id", {"default_branch": "main"}, "EDITOR"),
    ("POST", "/scan-profiles", {"scan_type": "DAST", "name": "nightly", "authorization_confirmed": True}, "EDITOR"),
    ("PUT", "/scan-profiles/profile-id", {"scan_type": "SAST", "name": "nightly", "enabled": False}, "EDITOR"),
    ("DELETE", "/scan-profiles/profile-id", None, "EDITOR"),
    ("POST", "/scan-profiles/profile-id/run", None, "EDITOR"),
    ("POST", "/scans", {"target_type": "SAST", "target": "repo-id"}, "EDITOR"),
    ("POST", "/scans/scan-id/cancel", None, "EDITOR"),
    # Findings: view and existing AI advice
    ("GET", "/findings", None, "VIEWER"),
    ("GET", "/insights", None, "VIEWER"),
    ("GET", "/analyses", None, "VIEWER"),
    # Findings: review state, reviewer, new AI explanation
    ("PATCH", "/findings/finding-id", {"review_state": "ACCEPTED"}, "EDITOR"),
    ("PATCH", "/findings/finding-id", {"assignee": "editor@example.com"}, "EDITOR"),
    ("POST", "/findings/finding-id/analysis", None, "EDITOR"),
    ("POST", "/scans/scan-id/analysis", None, "EDITOR"),
    # AI chat answers questions about the project and never acts on it
    ("POST", "/ai/chat", {"question": "Which finding is riskiest?"}, "VIEWER"),
    # Member management
    ("POST", "/invitations", {"email": "new@example.com", "role": "VIEWER"}, "OWNER"),
    ("PUT", "/members/member-id", {"role": "EDITOR"}, "OWNER"),
    ("DELETE", "/members/member-id", None, "OWNER"),
    # Personal controls
    ("GET", "/notifications", None, "VIEWER"),
    ("POST", "/notifications/read-all", None, "VIEWER"),
]


class RoleConnection:
    def __init__(self, role):
        self.role = role

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, _query, _params=()):
        return self

    def fetchone(self):
        return (self.role,) if self.role else None


def role_from_header(project, credential, _db, _actor, write=False, owner=False):
    """Apply the real shared policy, then stop before any domain work runs."""

    role = credential if credential in ROLES else None
    security.membership(project, credential, lambda: RoleConnection(role), lambda _c: ("user-id",), write, owner)
    raise HTTPException(ALLOWED, "allowed")


@pytest.fixture(scope="module")
def client():
    app = FastAPI()
    for routes in (projects_routes, scans_routes, findings_routes, ai_routes, notifications_routes):
        routes.register_routes(app)
    patches = [patch.object(service, "require_membership", role_from_header) for service in SERVICES]
    for active in patches:
        active.start()
    yield TestClient(app)
    for active in reversed(patches):
        active.stop()


@pytest.mark.parametrize("role", ROLES)
@pytest.mark.parametrize(("method", "path", "body", "minimum"), MATRIX)
def test_route_follows_the_role_matrix(client, method, path, body, minimum, role):
    response = client.request(method, BASE + path, json=body, headers={"x-demo-user": role})
    expected = ALLOWED if RANK[role] >= RANK[minimum] else 403
    assert response.status_code == expected, f"{role} {method} {path}: {response.text}"


@pytest.mark.parametrize(("method", "path", "body", "_minimum"), MATRIX)
def test_route_refuses_non_members(client, method, path, body, _minimum):
    response = client.request(method, BASE + path, json=body, headers={"x-demo-user": "stranger"})
    assert response.status_code == 403
