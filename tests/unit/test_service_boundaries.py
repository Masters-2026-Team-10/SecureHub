import ast
import importlib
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
        ("POST", "/api/internal/scans/projects/{project}/telegram"),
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
        ("GET", "/api/internal/ai/projects/{project}/provider"),
        ("GET", "/api/internal/ai/projects/{project}/guardrails"),
        ("POST", "/api/internal/ai/projects/{project}/telegram-chat"),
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
        ("GET", "/api/internal/ai/compat/projects/{project}/ai-settings"),
        ("PUT", "/api/internal/ai/compat/projects/{project}/ai-settings"),
        ("GET", "/api/internal/ai/compat/projects/{project}/ai-guardrails"),
        ("PUT", "/api/internal/ai/compat/projects/{project}/ai-guardrails"),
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
    sys.modules.pop("auth_service", None)
    sys.modules.pop("project_service", None)
    sys.modules.pop("scans_service", None)
    sys.modules.pop("findings_service", None)
    sys.modules.pop("ai_service", None)
    sys.modules.pop("notifications_service", None)
    sys.modules.pop("telegram_service", None)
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

    registrar = _load_registrar(service)
    legacy_app = importlib.import_module("securehub.legacy_app").app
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
        extra_routes = {
            ("GET", "/api/internal/ai/projects/{project}/provider"),
            ("GET", "/api/internal/ai/projects/{project}/guardrails"),
            ("POST", "/api/internal/ai/projects/{project}/telegram-chat"),
            ("GET", "/api/internal/ai/compat/projects/{project}/ai-settings"),
            ("PUT", "/api/internal/ai/compat/projects/{project}/ai-settings"),
            ("GET", "/api/internal/ai/compat/projects/{project}/ai-guardrails"),
            ("PUT", "/api/internal/ai/compat/projects/{project}/ai-guardrails"),
            ("POST", "/api/internal/ai/compat/projects/{project}/scans/{scan_id}/analysis"),
            ("POST", "/api/internal/ai/compat/projects/{project}/findings/{finding}/analysis"),
            ("GET", "/api/internal/ai/compat/projects/{project}/analyses"),
            ("GET", "/api/internal/ai/compat/projects/{project}/ai/conversations"),
            ("GET", "/api/internal/ai/compat/projects/{project}/ai/conversations/{conversation_id}/messages"),
            ("POST", "/api/internal/ai/compat/projects/{project}/ai/chat"),
        } if service == "ai-analysis" else set()
        if service == "scans":
            extra_routes.add(("POST", "/api/internal/scans/projects/{project}/telegram"))
        assert set(extracted) == set(legacy) | extra_routes
        for key in set(extracted) - extra_routes:
            extracted_route = extracted[key]
            legacy_route = legacy[key]
            assert list(inspect.signature(extracted_route.endpoint).parameters) == list(
                inspect.signature(legacy_route.endpoint).parameters
            )
            assert extracted_route.status_code == legacy_route.status_code
            assert extracted_route.response_model == legacy_route.response_model
        assert set(app.openapi()["paths"]) == set(legacy_app.openapi()["paths"]) | {
            path for _, path in extra_routes
        }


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
        ("POST", "/api/internal/scans/projects/{project}/telegram"),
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


def test_background_worker_startup_is_owned_by_scans_and_telegram():
    scans_app, _ = _service_app("scans")
    telegram_app, _ = _service_app("telegram")
    authentication_app, _ = _service_app("authentication")
    passive_services = [
        _service_app(service)[0]
        for service in ("projects", "findings", "ai-analysis", "notifications")
    ]

    assert [handler.__name__ for handler in scans_app.router.on_startup] == [
        "start_scans_runtime"
    ]
    assert [handler.__name__ for handler in scans_app.router.on_shutdown] == [
        "stop_scans_runtime"
    ]
    assert [handler.__name__ for handler in telegram_app.router.on_startup] == [
        "start_telegram_runtime"
    ]
    assert [handler.__name__ for handler in telegram_app.router.on_shutdown] == [
        "stop_telegram_runtime"
    ]
    assert [handler.__name__ for handler in authentication_app.router.on_startup] == [
        "initialize_local_passwords"
    ]
    assert authentication_app.router.on_shutdown == []
    assert all(not app.router.on_startup and not app.router.on_shutdown for app in passive_services)


def test_legacy_runtime_has_no_domain_startup_hooks():
    legacy_source = (SHARED / "securehub" / "legacy_app.py").read_text()

    assert "@app.on_event(\"startup\")" not in legacy_source
    assert "def initialize_local_passwords" not in legacy_source
    assert "def start_scan_scheduler" not in legacy_source


def test_authentication_routes_do_not_import_legacy_runtime():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("authentication")
    assert "securehub.legacy_app" not in sys.modules


def test_projects_routes_have_only_the_documented_compatibility_imports():
    route_source = (SERVICES / "projects" / "routes.py").read_text()
    assert "securehub.legacy_app" not in route_source

    service_source = (SERVICES / "projects" / "project_service.py").read_text()
    tree = ast.parse(service_source)
    imported = {
        alias.name
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom) and node.module == "securehub.legacy_app"
        for alias in node.names
    }
    assert imported == set()


def test_scans_routes_do_not_import_legacy_runtime():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("scans")
    assert "securehub.legacy_app" not in sys.modules


def test_findings_routes_have_only_documented_ai_compatibility_imports():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("findings")
    assert "securehub.legacy_app" not in sys.modules

    service_source = (SERVICES / "findings" / "findings_service.py").read_text()
    tree = ast.parse(service_source)
    imported = {
        alias.name
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom) and node.module == "securehub.legacy_app"
        for alias in node.names
    }
    assert imported == set()


def test_ai_routes_do_not_import_legacy_runtime():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("ai-analysis")
    assert "securehub.legacy_app" not in sys.modules


def test_ai_compatibility_contract_requires_internal_identity_and_token():
    source = (SERVICES / "ai-analysis" / "routes.py").read_text()
    assert "x_internal_user_id" in source
    assert "_require_internal_token" in source
    assert "membership_for_user" in source


def test_legacy_runtime_contains_only_ai_compatibility_calls():
    source = (SHARED / "securehub" / "legacy_app.py").read_text()
    for symbol in (
        "configured_ai_providers",
        "project_ai_provider",
        "run_security_analysis",
        "run_security_chat",
        "create_analysis",
        "existing_analysis",
        "analysis_items",
    ):
        assert f"def {symbol}" not in source
    assert "from services.ai-analysis" not in source
    assert "from securehub.ai_client import" in source


def test_notifications_routes_do_not_import_legacy_runtime():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("notifications")
    assert "securehub.legacy_app" not in sys.modules

    service_source = (SERVICES / "notifications" / "notifications_service.py").read_text()
    tree = ast.parse(service_source)
    imported = {
        alias.name
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom) and node.module == "securehub.legacy_app"
        for alias in node.names
    }
    assert imported == set()


def test_telegram_routes_do_not_import_legacy_runtime():
    sys.modules.pop("securehub.legacy_app", None)
    _load_registrar("telegram")
    assert "securehub.legacy_app" not in sys.modules

    service_source = (SERVICES / "telegram" / "telegram_service.py").read_text()
    tree = ast.parse(service_source)
    imported = {
        alias.name
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom) and node.module == "securehub.legacy_app"
        for alias in node.names
    }
    assert imported == set()


def test_scans_service_does_not_use_legacy_ai_fallback():
    source = (SERVICES / "scans" / "scans_service.py").read_text()
    assert "securehub.legacy_app" not in source
    assert "create_analysis" not in source
