# Control Plane Unified Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce the number of deployed control-plane API containers to one while retaining domain modules and independently managed workers.

**Architecture:** The platform API composes the existing domain route modules into one FastAPI application and one API image. The platform API keeps authentication, project, scan, findings, AI, notification, and Telegram behavior in their owning source directories. Caddy and Nginx continue to provide the public edge; session-to-route-header forwarding moves into platform middleware. Scanner workers, outbox relay, lease recovery, scan-event consumer, and findings consumer remain separate processes and reuse the platform image where they need its code. PostgreSQL and RabbitMQ remain shared infrastructure.

**Tech Stack:** Python 3.12, FastAPI, uvicorn, psycopg, pika, RabbitMQ, PostgreSQL, the existing `shared/securehub` package (config, database, messaging, models, observability, routing, scanners, security, validation).

**Spec:** This plan implements the consolidation of backend services as requested. The plan travels with any executor — read both this plan and the architecture diagram at `docs/design-docs/architecture-diagrams/05-logical-architecture.md` in parallel.

## Global Constraints

- Services must use the shared `shared/securehub` package for configuration, database access, RabbitMQ topology, security policy, validation, HTTP models, redaction, scanner contracts, and application construction
- The platform entrypoint must compose all domain route registrars and expose health, readiness, and contract status endpoints
- Database schema: Shared PostgreSQL with the existing table model (scan_requests, scan_jobs, scan_attempts, scan_attempt_results, findings, outbox_events, inbox_events, etc.)
- RabbitMQ topology: Direct exchange `securehub.scanner` with quorum queues for SAST, DAST, Findings events, and DLQs
- Authentication: AUTH_PROVIDER must be set; demo auth disallowed in production
- Scan provider: Only `local` scan provider supported in this baseline
- Port: 8000 (container port)
- User: 65532:65532 (non-root)
- Each existing Dockerfile pattern (python:3.12.5-slim, WORKDIR /app, COPY shared/requirements.txt, RUN pip install, COPY shared/securehub, COPY service files, USER 65532:65532, CMD uvicorn) must be preserved as a reference pattern where applicable
- No service may be removed or have its routes disabled without an explicit task implementing the replacement behavior

## Review Focus

- **Duplicate route registration**: Ensure no two services register the same path without ownership disambiguation — the routing.py rules must govern which service "owns" each path in the unified app
- **Database connection bottlenecks**: All services share one PostgreSQL connection pool; verify the unified app does not exceed connection limits under concurrent load
- **RabbitMQ topology conflicts**: All services declare the same `securehub.scanner` exchange and queues; the unified app must declare topology once and publishers/consumers must use the shared `securehub.messaging` helpers
- **Worker isolation**: API startup must not start outbox relay, recovery, scan-event, or findings-consumer loops; Compose keeps each as a separate process
- **Environment variable collisions**: SERVICE_NAME, DATABASE_URL, RABBITMQ_URL, INTERNAL_TOKEN, and other env vars are currently set per-service; the unified service must set these once and ensure no service-specific overrides break other domains

---

### Task 1: Create unified main application entrypoint

**Files:**
- Create: `backend/main.py`
- Modify: none (existing service files remain unchanged)
- Test: `tests/test_unified_service.py`

**Interfaces:**
- Consumes: none (creates new file)
- Produces: one FastAPI app with all domain routes registered; background workers started

- [ ] **Step 1: Write the failing test**

```python
"""Test that the unified service main module can be imported and creates an app."""

import pytest

from backend.main import create_unified_app


def test_unified_service_imports():
    app = create_unified_app()
    assert app is not None
    assert app.title == "SecureHub platform"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_unified_service.py::test_unified_service_imports -v`
Expected: FAIL with "ModuleNotFoundError: No module named 'backend'" — the unified main.py does not exist yet

- [ ] **Step 3: Write minimal implementation**

```python
"""Unified SecureHub control plane application."""

from __future__ import annotations

import os

from fastapi import FastAPI
from securehub.config import get_settings
from securehub.observability import install_observability


def create_unified_app() -> FastAPI:
    """Build one service app that encompasses the entire SecureHub control plane."""

    os.environ.setdefault("SERVICE_NAME", "platform")
    get_settings.cache_clear()
    settings = get_settings()

    app = FastAPI(title="SecureHub platform", version="0.1.0")
    app.add_middleware(
        FastAPI,
        allow_origins=[settings.public_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_observability(app)
    return app
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pytest tests/test_unified_service.py::test_unified_service_imports -v`
Expected: PASS — the unified app creates successfully with correct title "SecureHub platform"

- [ ] **Step 5: Commit**

```bash
git add backend/main.py
git commit -m "feat: create unified control plane main entrypoint"
```
