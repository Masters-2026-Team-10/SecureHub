import importlib.util
import inspect
import os
import sys
from pathlib import Path

from fastapi.routing import APIRoute

ROOT = Path(__file__).resolve().parents[2]
SHARED = ROOT / "backend" / "shared"
SERVICES = ROOT / "backend" / "services"
sys.path.insert(0, str(SHARED))

SERVICE_DIRS = {
    "authentication": "authentication",
    "projects": "projects",
    "scans": "scans",
    "findings": "findings",
    "ai-analysis": "ai-analysis",
    "notifications": "notifications",
    "telegram": "telegram",
}

EXPECTED_DOMAIN_ROUTES = {
    "authentication": {
        ("GET", "/api/v1/auth/config"),
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/logout"),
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
        ("GET", "/api/v1/projects/{project}/security-documents"),
        ("GET", "/api/v1/security-documents"),
        ("POST", "/api/v1/security-documents"),
        ("DELETE", "/api/v1/security-documents/{document_id}"),
        ("POST", "/api/v1/projects/{project}/security-documents"),
        ("DELETE", "/api/v1/projects/{project}/security-documents/{document_id}"),
        ("GET", "/api/v1/projects/{project}/integrations"),
    },
    "scans": {
        ("GET", "/api/v1/projects/{project}/scan-types"),
        ("GET", "/api/v1/projects/{project}/scan-profiles"),
        ("POST", "/api/v1/projects/{project}/scan-profiles"),
        ("PUT", "/api/v1/projects/{project}/scan-profiles/{profile_id}"),
        ("POST", "/api/v1/projects/{project}/scan-profiles/{profile_id}/run"),
        ("POST", "/api/v1/projects/{project}/scans"),
        ("GET", "/api/v1/projects/{project}/scans"),
    },
    "findings": {
        ("GET", "/api/v1/projects/{project}/findings"),
        ("GET", "/api/v1/projects/{project}/insights"),
        ("GET", "/api/v1/projects/{project}/governance"),
        ("PATCH", "/api/v1/projects/{project}/findings/{finding}"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/comments"),
    },
    "ai-analysis": {
        ("GET", "/api/v1/projects/{project}/ai-settings"),
        ("PUT", "/api/v1/projects/{project}/ai-settings"),
        ("GET", "/api/v1/projects/{project}/ai-guardrails"),
        ("PUT", "/api/v1/projects/{project}/ai-guardrails"),
        ("POST", "/api/v1/projects/{project}/scans/{scan_id}/analysis"),
        ("POST", "/api/v1/projects/{project}/findings/{finding}/analysis"),
        ("GET", "/api/v1/projects/{project}/analyses"),
        ("GET", "/api/v1/projects/{project}/ai/conversations"),
        ("GET", "/api/v1/projects/{project}/ai/conversations/{conversation_id}/messages"),
        ("POST", "/api/v1/projects/{project}/ai/chat"),
        ("POST", "/api/internal/ai/projects/{project}/scans/{scan_id}"),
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
        ("POST", "/api/v1/telegram/webhook"),
    },
}


def _load_registrar(service: str):
    os.environ["DATABASE_URL"] = "postgresql://unused:unused@localhost/unused"
    os.environ["SERVICE_NAME"] = service
    from securehub.config import get_settings

    get_settings.cache_clear()
    route_path = SERVICES / SERVICE_DIRS[service] / "routes.py"
    module_name = f"securehub_test_routes_{service.replace('-', '_')}"
    sys.modules.pop(module_name, None)
    sys.modules.pop("securehub.legacy_app", None)
    spec = importlib.util.spec_from_file_location(module_name, route_path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module.register_routes


def _service_app(service: str):
    from securehub.app_factory import create_service_app

    registrar = _load_registrar(service)
    legacy_app = sys.modules["securehub.legacy_app"].app
    return create_service_app(service, registrar), legacy_app


def _route_records(app):
    return {
        (method, route.path): route
        for route in app.routes
        if isinstance(route, APIRoute)
        for method in route.methods
    }


def _route_list(app):
    return [
        (method, route.path, route)
        for route in app.routes
        if isinstance(route, APIRoute)
        for method in route.methods
    ]


def test_service_factory_exposes_exact_owned_routes():
    common = {
        ("GET", "/health"),
        ("GET", "/ready"),
        ("GET", "/api/v1/openapi-status"),
    }
    for service, expected in EXPECTED_DOMAIN_ROUTES.items():
        app, _ = _service_app(service)
        records = _route_records(app)
        assert set(records) == expected | common
        listed = _route_list(app)
        assert len(listed) == len({(method, path) for method, path, _ in listed})


def test_extracted_routes_match_legacy_signatures_and_openapi():
    for service in EXPECTED_DOMAIN_ROUTES:
        app, legacy_app = _service_app(service)
        extracted = _route_records(app)
        legacy = _route_records(legacy_app)
        assert set(extracted) == set(legacy)
        for key in extracted:
            extracted_route = extracted[key]
            legacy_route = legacy[key]
            assert list(inspect.signature(extracted_route.endpoint).parameters) == list(
                inspect.signature(legacy_route.endpoint).parameters
            )
            assert extracted_route.status_code == legacy_route.status_code
            assert extracted_route.response_model == legacy_route.response_model
        assert set(app.openapi()["paths"]) == set(legacy_app.openapi()["paths"])


def test_route_status_codes_match_legacy_contract():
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
    }
    expected_no_content = {
        ("POST", "/api/v1/auth/logout"),
        ("DELETE", "/api/v1/projects/{project}/members/{user_id}"),
        ("DELETE", "/api/v1/security-documents/{document_id}"),
        ("DELETE", "/api/v1/projects/{project}/security-documents/{document_id}"),
        ("DELETE", "/api/v1/projects/{project}/telegram"),
        ("POST", "/api/v1/telegram/webhook"),
    }
    for service in EXPECTED_DOMAIN_ROUTES:
        app, _ = _service_app(service)
        records = _route_records(app)
        for key, route in records.items():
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
    for service_dir in SERVICE_DIRS.values():
        source = (SERVICES / service_dir / "main.py").read_text()
        assert "create_service_app" in source
        assert "register_routes" in source
        assert "from securehub_app import app" not in source


def test_authentication_service_initializes_seeded_passwords_on_startup():
    app, _ = _service_app("authentication")

    assert any(
        handler.__name__ == "initialize_local_passwords"
        for handler in app.router.on_startup
    )
