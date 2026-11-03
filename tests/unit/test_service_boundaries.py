import importlib.util
import os
import sys
from pathlib import Path

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
SHARED = ROOT / "backend" / "shared"
DOMAINS = ROOT / "backend" / "domains"
sys.path.insert(0, str(SHARED))

SERVICE_DIRS = {
    "authentication": "authentication",
    "projects": "projects",
    "scans": "scans",
    "findings": "findings",
    "ai-analysis": "ai_analysis",
    "notifications": "notifications",
    "telegram": "telegram",
}

COMMON_ROUTES = {
    ("GET", "/health"),
    ("GET", "/ready"),
    ("GET", "/api/v1/openapi-status"),
}

EXPECTED_DOMAIN_ROUTES = {
    "authentication": {
        ("GET", "/api/v1/auth/config"),
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/cognito/session"),
        ("POST", "/api/v1/auth/logout"),
        ("POST", "/api/v1/auth/password/change"),
        ("GET", "/api/v1/auth/me"),
    },
    "projects": {
        ("GET", "/api/v1/projects"),
        ("POST", "/api/v1/projects"),
        ("GET", "/api/v1/projects/{project}/dashboard"),
        ("GET", "/api/v1/projects/{project}/members"),
        ("POST", "/api/v1/projects/{project}/invitations"),
        ("DELETE", "/api/v1/projects/{project}/members/{user_id}"),
        ("PUT", "/api/v1/projects/{project}/members/{user_id}"),
        ("GET", "/api/v1/projects/{project}/repositories"),
        ("POST", "/api/v1/projects/{project}/repositories"),
        ("GET", "/api/v1/projects/{project}/repositories/default-branch"),
        ("PATCH", "/api/v1/projects/{project}/repositories/{repository}"),
        ("GET", "/api/v1/projects/{project}/security-documents"),
        ("GET", "/api/v1/security-documents"),
        ("POST", "/api/v1/security-documents"),
        ("DELETE", "/api/v1/security-documents/{document_id}"),
        ("POST", "/api/v1/projects/{project}/security-documents"),
        ("DELETE", "/api/v1/projects/{project}/security-documents/{document_id}"),
        ("GET", "/api/v1/platform/service-health"),
    },
    "scans": {
        ("POST", "/api/internal/scans/projects/{project}/telegram"),
        ("GET", "/api/v1/projects/{project}/scan-types"),
        ("GET", "/api/v1/projects/{project}/scan-profiles"),
        ("POST", "/api/v1/projects/{project}/scan-profiles"),
        ("PUT", "/api/v1/projects/{project}/scan-profiles/{profile_id}"),
        ("DELETE", "/api/v1/projects/{project}/scan-profiles/{profile_id}"),
        ("POST", "/api/v1/projects/{project}/scan-profiles/{profile_id}/run"),
        ("POST", "/api/v1/projects/{project}/scans"),
        ("GET", "/api/v1/projects/{project}/scans"),
        ("POST", "/api/v1/projects/{project}/scans/{scan_id}/cancel"),
        ("GET", "/api/v1/projects/{project}/scans/{scan_id}/attempts"),
        ("POST", "/api/internal/scanner-jobs/{job_id}/claim"),
        ("POST", "/api/internal/scanner-jobs/{job_id}/heartbeat"),
        ("POST", "/api/internal/scanner-jobs/{job_id}/result"),
    },
    "findings": {
        ("GET", "/api/v1/projects/{project}/findings"),
        ("GET", "/api/v1/projects/{project}/insights"),
        ("GET", "/api/v1/projects/{project}/governance"),
        ("PATCH", "/api/v1/projects/{project}/findings/{finding}"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/comments"),
    },
    "ai-analysis": {
        ("GET", "/api/internal/ai/projects/{project}/provider"),
        ("GET", "/api/internal/ai/projects/{project}/guardrails"),
        ("POST", "/api/internal/ai/projects/{project}/telegram-chat"),
        ("GET", "/api/v1/projects/{project}/ai-status"),
        ("GET", "/api/v1/projects/{project}/ai-guardrails"),
        ("POST", "/api/v1/projects/{project}/scans/{scan_id}/analysis"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/analysis"),
        ("GET", "/api/v1/projects/{project}/analyses"),
        ("GET", "/api/v1/projects/{project}/ai/conversations"),
        ("GET", "/api/v1/projects/{project}/ai/conversations/{conversation_id}/messages"),
        ("POST", "/api/v1/projects/{project}/ai/chat"),
        ("POST", "/api/internal/ai/projects/{project}/scans/{scan_id}"),
        ("GET", "/api/internal/ai/compat/projects/{project}/ai-guardrails"),
        ("POST", "/api/internal/ai/compat/projects/{project}/scans/{scan_id}/analysis"),
        ("POST", "/api/internal/ai/compat/projects/{project}/findings/{finding}/analysis"),
        ("GET", "/api/internal/ai/compat/projects/{project}/analyses"),
        ("GET", "/api/internal/ai/compat/projects/{project}/ai/conversations"),
        ("GET", "/api/internal/ai/compat/projects/{project}/ai/conversations/{conversation_id}/messages"),
        ("POST", "/api/internal/ai/compat/projects/{project}/ai/chat"),
    },
    "notifications": {
        ("GET", "/api/v1/projects/{project}/notifications"),
        ("PATCH", "/api/v1/projects/{project}/notifications/{notification_id}"),
        ("POST", "/api/v1/projects/{project}/notifications/read-all"),
        ("PUT", "/api/v1/projects/{project}/notification-preferences"),
    },
    "telegram": {
        ("GET", "/api/v1/projects/{project}/telegram"),
        ("POST", "/api/v1/projects/{project}/telegram/link"),
        ("DELETE", "/api/v1/projects/{project}/telegram"),
        ("DELETE", "/api/v1/projects/{project}/scan-profiles/{profile_id}"),
        ("POST", "/api/v1/telegram/webhook"),
    },
}


def _load_registrar(service: str):
    os.environ["DATABASE_URL"] = "postgresql://unused:unused@localhost/unused"
    os.environ["SERVICE_NAME"] = service
    from securehub.config import get_settings

    get_settings.cache_clear()
    route_path = DOMAINS / SERVICE_DIRS[service] / "routes.py"
    module_name = f"securehub_test_routes_{service.replace('-', '_')}"
    sys.modules.pop(module_name, None)
    for dependency in (
        "auth_service",
        "project_service",
        "service_health",
        "scans_service",
        "findings_service",
        "ai_service",
        "notifications_service",
        "telegram_service",
    ):
        sys.modules.pop(dependency, None)
    route_dir = str(route_path.parent)
    sys.path.insert(0, route_dir)
    spec = importlib.util.spec_from_file_location(module_name, route_path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    try:
        spec.loader.exec_module(module)
    finally:
        if sys.path[0] == route_dir:
            sys.path.pop(0)
    return module.register_routes


def _service_app(service: str):
    from securehub.app_factory import create_service_app

    return create_service_app(service, _load_registrar(service))


def _route_records(app):
    records = {}
    def collect(router):
        for route in getattr(router, 'routes', []):
            if isinstance(route, APIRoute):
                for method in getattr(route, 'methods', set()) or set():
                    if method in {'HEAD', 'OPTIONS'}:
                        continue
                    records[(method, route.path)] = route
            elif type(route).__name__ == '_IncludedRouter':
                try:
                    collect(route.original_router)
                except Exception:
                    pass
            elif hasattr(route, 'routes'):
                collect(route)
            elif hasattr(route, 'router'):
                collect(route.router)
    collect(app)
    return records


def _route_list(app):
    routes = []
    def collect(router):
        for route in getattr(router, 'routes', []):
            if isinstance(route, APIRoute):
                for method in getattr(route, 'methods', set()) or set():
                    if method in {'HEAD', 'OPTIONS'}:
                        continue
                    routes.append((method, route.path))
            elif type(route).__name__ == '_IncludedRouter':
                try:
                    collect(route.original_router)
                except Exception:
                    pass
            elif hasattr(route, 'routes'):
                collect(route)
            elif hasattr(route, 'router'):
                collect(route.router)
    collect(app)
    return routes


def test_service_factory_exposes_exact_owned_routes():
    for service, expected in EXPECTED_DOMAIN_ROUTES.items():
        app = _service_app(service)
        assert set(_route_records(app)) == expected | COMMON_ROUTES
        listed = _route_list(app)
        assert len(listed) == len(set(listed))


def test_extracted_routes_match_explicit_contract():
    for service, expected in EXPECTED_DOMAIN_ROUTES.items():
        app = _service_app(service)
        expected_routes = expected | COMMON_ROUTES
        assert set(_route_records(app)) == expected_routes
        assert set(app.openapi()["paths"]) == {path for _, path in expected_routes}


def test_route_status_codes_match_contract():
    expected_created = {
        ("POST", "/api/v1/projects"),
        ("POST", "/api/v1/projects/{project}/invitations"),
        ("POST", "/api/v1/projects/{project}/repositories"),
        ("POST", "/api/v1/security-documents"),
        ("POST", "/api/v1/projects/{project}/security-documents"),
        ("POST", "/api/v1/projects/{project}/scan-profiles"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/comments"),
        ("POST", "/api/v1/projects/{project}/scans/{scan_id}/analysis"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/analysis"),
        ("POST", "/api/internal/ai/projects/{project}/scans/{scan_id}"),
    }
    expected_accepted = {
        ("POST", "/api/v1/projects/{project}/scan-profiles/{profile_id}/run"),
        ("POST", "/api/v1/projects/{project}/scans"),
        ("POST", "/api/internal/scans/projects/{project}/telegram"),
    }
    expected_no_content = {
        ("POST", "/api/v1/auth/logout"),
        ("POST", "/api/v1/auth/password/change"),
        ("DELETE", "/api/v1/projects/{project}/members/{user_id}"),
        ("DELETE", "/api/v1/security-documents/{document_id}"),
        ("DELETE", "/api/v1/projects/{project}/security-documents/{document_id}"),
        ("DELETE", "/api/v1/projects/{project}/telegram"),
        ("DELETE", "/api/v1/projects/{project}/scan-profiles/{profile_id}"),
        ("POST", "/api/v1/telegram/webhook"),
    }
    for service in EXPECTED_DOMAIN_ROUTES:
        for key, route in _route_records(_service_app(service)).items():
            if key in expected_created:
                assert route.status_code == 201
            elif key in expected_accepted:
                assert route.status_code == 202
            elif key in expected_no_content:
                assert route.status_code == 204


def test_unknown_service_is_rejected():
    from securehub.app_factory import create_service_app

    try:
        create_service_app("unknown", lambda app: None)
    except ValueError as exc:
        assert "unknown SecureHub service" in str(exc)
    else:
        raise AssertionError("unknown service was accepted")


def test_service_entrypoints_use_factory_and_local_registrar():
    from backend.main import app

    expected_routes = set().union(*EXPECTED_DOMAIN_ROUTES.values()) | COMMON_ROUTES
    assert app.title == "SecureHub platform"
    assert set(_route_records(app)) == expected_routes
    routes = _route_list(app)
    assert len(routes) == len(set(routes))


def _record_domain_runtimes(monkeypatch) -> list[str]:
    """Replace the lifespan's domain runtime calls with recorded events."""
    from backend.domains.authentication import auth_service
    from backend.domains.scans import scans_service
    from backend.domains.telegram import telegram_service

    events: list[str] = []

    def recorder(label: str):
        def record() -> None:
            events.append(label)

        return record

    for module, name, label in (
        (auth_service, "initialize_local_passwords", "start:auth"),
        (scans_service, "start_scans_runtime", "start:scans"),
        (telegram_service, "start_telegram_runtime", "start:telegram"),
        (scans_service, "stop_scans_runtime", "stop:scans"),
        (telegram_service, "stop_telegram_runtime", "stop:telegram"),
    ):
        monkeypatch.setattr(module, name, recorder(label))
    return events


def test_authentication_service_initializes_seeded_passwords_on_startup(monkeypatch):
    from backend.main import app

    events = _record_domain_runtimes(monkeypatch)
    with TestClient(app):
        pass

    assert events[0] == "start:auth"
    assert events.count("start:auth") == 1


def test_app_lifespan_starts_and_stops_domain_runtimes_once(monkeypatch):
    from backend.main import app

    events = _record_domain_runtimes(monkeypatch)
    with TestClient(app):
        pass

    assert events == [
        "start:auth",
        "start:scans",
        "start:telegram",
        "stop:scans",
        "stop:telegram",
    ]


def test_domain_runtimes_stop_when_the_app_raises(monkeypatch):
    from backend.main import app

    events = _record_domain_runtimes(monkeypatch)
    try:
        with TestClient(app):
            raise RuntimeError("failure while serving")
    except RuntimeError:
        pass
    else:
        raise AssertionError("the serving failure did not propagate")

    assert [event for event in events if event.startswith("stop:")] == [
        "stop:scans",
        "stop:telegram",
    ]


def test_compatibility_runtime_is_retired():
    assert not (SHARED / "securehub_app.py").exists()
    assert not (SHARED / "securehub" / "legacy_app.py").exists()


def test_service_modules_do_not_reference_compatibility_runtime():
    files = list(DOMAINS.glob("**/*.py")) + list((SHARED / "securehub").glob("*.py"))
    assert all(
        "securehub_app" not in path.read_text(encoding="utf-8")
        and "legacy_app" not in path.read_text(encoding="utf-8")
        for path in files
    )


def test_ai_internal_contract_requires_authenticated_identity():
    source = (DOMAINS / "ai_analysis" / "routes.py").read_text()
    assert "x_internal_user_id" in source
    assert "_require_internal_token" in source
    assert "membership_for_user" in source


def test_scans_service_does_not_use_legacy_ai_fallback():
    source = (DOMAINS / "scans" / "scans_service.py").read_text()
    assert "securehub.legacy_app" not in source
    assert "create_analysis" not in source
