# Backend Unification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish aligning the backend source layout, schemas, test ownership, documentation, and CI with the unified platform API and separate worker roles described in `05-logical-architecture.md`.

**Architecture:** Keep domain modules in `backend/domains`, shared primitives in `backend/shared`, API composition in `backend/main.py` and `backend/app`, and separately run worker roles in `backend/workers` (with scanner executables under `services/scanners`). Move HTTP request schemas to their owning domain packages; keep only genuinely shared contracts in shared modules. Keep repository-wide backend unit tests under `tests/unit` while they span domains and infrastructure.

**Tech Stack:** Python 3.12, FastAPI, Pydantic, pytest, Docker Compose, GitHub Actions, Graphify.

**Spec:** `docs/design-docs/architecture-diagrams/05-logical-architecture.md`; repository layout reference: `docs/design-docs/repository-structure.md`.

## Global Constraints

- The API Gateway authenticates and routes; domain services authorize every project-scoped request themselves.
- Scanner workers accept versioned jobs and return normalized versioned results. They do not become general command runners.
- Preserve existing API routes, serialized field names, environment names, authorization behavior, and deployment behavior during this organizational migration.
- Keep recovery, relay, and event consumers as separate processes from the platform API.
- Do not move all unit tests into `backend`; keep cross-domain/backend unit tests in `tests/unit` and acceptance tests in `tests/acceptance`.
- Do not add compatibility re-export modules unless a documented external or internal caller requires one.

## Review Focus

- Schema relocation changes import paths but must not change request validation, aliases, or generated OpenAPI schemas; pin these through focused schema tests.
- The Telegram and Scans domains currently share Telegram-named schemas; explicitly resolve contract ownership and test both callers.
- Stale CI or documentation paths can allow deleted entrypoints to remain referenced; validate all canonical compile targets and search for obsolete paths.
- Session-to-identity header mapping is security-sensitive; test bearer parsing, cookie precedence, case-insensitive header matching, whitespace, and existing identity headers.
- Tests use mixed import roots today; the selected import setup must work in local pytest and CI without per-test sys.path changes.

---

### Task 1: Establish backend import and test conventions

**Files:**
- Modify: `tests/conftest.py`
- Modify: `tests/unit/test_backend_modules.py`
- Modify: `tests/unit/test_platform.py`
- Modify: `backend/requirements-dev.txt` only if a development dependency is needed for the chosen standard import setup

**Interfaces:**
- Consumes: Current package roots `backend`, `backend/domains`, `backend/shared`, and `backend/workers`.
- Produces: A single documented pytest import convention that does not require individual test modules to edit `sys.path`.

- [ ] Inventory all test-level `sys.path` edits and imports using both `securehub.*` and `backend.shared.securehub.*`.
- [ ] Choose the repository-root package import form (`backend.shared.securehub.*`) or a single pytest-managed source root; apply it consistently in conftest and tests.
- [ ] Remove test-level path manipulation and obsolete dynamic gateway imports; keep behavior assertions against `backend.shared.securehub.routing`.
- [ ] Run `pytest -q tests/unit` and confirm imports pass from the repository root.

### Task 2: Move request schemas to domain packages

**Files:**
- Create: `backend/domains/authentication/schemas.py`
- Create: `backend/domains/projects/schemas.py`
- Create: `backend/domains/scans/schemas.py`
- Create: `backend/domains/findings/schemas.py`
- Create: `backend/domains/notifications/schemas.py`
- Create: `backend/domains/ai_analysis/schemas.py`
- Create: `backend/domains/telegram/schemas.py` if Telegram owns the Telegram request schemas after the ownership decision below
- Delete: `backend/shared/securehub/models.py` after all imports are migrated
- Modify: Domain routes/services and `tests/unit` modules that import those schemas

**Interfaces:**
- Consumes: Existing Pydantic schema class names and validation behavior in `backend/shared/securehub/models.py`.
- Produces: Domain-local schemas imported from `backend.domains.<domain>.schemas`.

- [ ] Decide ownership of `TelegramScanIn`: keep it with Scans if it is part of the scan creation API, or move it to Telegram if it is only the Telegram adapter input. If both domains need distinct payloads, define separate boundary schemas and map explicitly.
- [ ] Move `LoginIn`, `PasswordChangeIn` to Authentication; `InviteIn`, `ProjectIn`, `RepositoryIn`, `RoleIn` to Projects; `ScanIn`, `ScanProfileIn` to Scans; `CommentIn`, `FindingUpdateIn` to Findings; `PreferenceIn` to Notifications; `AnalysisIn`, `ChatIn`, `AISettingsIn` to AI Analysis; and Telegram-specific request schemas to their selected owner.
- [ ] Update all backend and test imports. Keep shared infrastructure modules independent of domain schemas to avoid inward dependency violations and import cycles.
- [ ] Add or update tests asserting aliases, constraints, defaults, and representative invalid input for schemas whose imports or ownership change.
- [ ] Run `pytest -q tests/unit`; search to confirm no imports of `securehub.models` or `backend.shared.securehub.models` remain.

### Task 3: Finish the routing helper and focused tests

**Files:**
- Modify: `backend/shared/securehub/routing.py`
- Modify: `tests/unit/test_platform.py` or create `tests/unit/test_routing.py`

**Interfaces:**
- Consumes: Existing `owner(path: str) -> str | None` and `route_is_owned(path: str, service: str) -> bool` behavior.
- Produces: Typed `add_session_header(headers: Mapping[str, str], session: str | None) -> dict[str, str]` helper, preserving existing identity-header precedence and bearer fallback behavior.

- [ ] Add tests for cookie session, bearer fallback, explicit session precedence, an existing `x-demo-user` header with different casing, empty/whitespace bearer values, and unrelated headers.
- [ ] Type and implement the helper without changing the platform middleware’s externally visible identity mapping.
- [ ] Run focused routing tests and the full backend unit suite.

### Task 4: Align documentation and CI with the canonical layout

**Files:**
- Modify: `.github/workflows/01-backend-validation.yml`
- Modify: `CONTRIBUTING.md`
- Modify: `README.md`
- Modify: `backend/README.md`
- Modify: `docs/design-docs/repository-structure.md`
- Modify: applicable architecture gap/work-item docs under `docs/exec-plans/`
- Modify: Compose/deployment definitions only if they still point to removed API entrypoints

**Interfaces:**
- Consumes: Canonical source and test layout established by Tasks 1–3 and the recent migration commits.
- Produces: Consistent documented commands and deployable role paths, matching `05-logical-architecture.md`.

- [ ] Update repository tree and ownership descriptions to name `backend/domains`, `backend/shared`, `backend/app`, and `backend/workers`; retain scanner paths under `services/scanners`.
- [ ] Replace obsolete `backend/services/*` references and removed per-service API entrypoint references; preserve references that are historical context and label them as such.
- [ ] Update backend validation compilation targets to compile current domain modules, shared modules, app modules, worker-role entrypoints, and scanner workers; keep `pytest -q tests/unit` as the unit-test command.
- [ ] Document that backend unit tests stay at root while they span multiple backend domains and infrastructure; frontend unit tests remain under `frontend/web/tests/unit`, and running-stack tests under `tests/acceptance`.
- [ ] Search docs, workflows, scripts, Compose files, and deployment definitions for obsolete source paths and launcher targets.

### Task 5: Verify the unified migration and refresh the graph

**Files:**
- No planned source changes; fix any path or behavior regression found in the preceding tasks.

**Interfaces:**
- Consumes: Completed Tasks 1–4.
- Produces: Verified repository state consistent with the architecture document.

- [ ] Run `python -m py_compile` against all current Python source roots using the updated CI command.
- [ ] Run `pytest -q tests/unit` and the relevant acceptance checks for unified API routes and worker launch configuration.
- [ ] Validate Compose/deployment configuration and launcher syntax using the repository’s existing CI-equivalent commands.
- [ ] Run `~/.local/bin/graphify update .` and inspect `git diff --check` plus `git status --short` to ensure the graph and documentation changes are included without disturbing unrelated work.
- [ ] Confirm that API paths, schemas, database ownership, worker process boundaries, and test commands still agree with `05-logical-architecture.md`.
