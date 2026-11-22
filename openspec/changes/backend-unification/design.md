# Design

## Context

See proposal.md - Why and What Changes. The backend migration to `backend/domains`, `backend/shared`, `backend/app`, `backend/workers` is in flight, but schemas still live in `backend/shared/securehub/models.py`, test imports use mixed roots (`securehub.*` and `backend.shared.securehub.*`), the routing helper needs a typed `add_session_header`, and docs/CI targets still reference the old `backend/services/` layout. Constraints:
- Preserve existing API routes, serialized field names, environment names, authorization behavior, and deployment behavior.
- Keep recovery, relay, and event consumers as separate processes from the platform API.
- Keep cross-domain unit tests under `tests/unit`; acceptance tests under `tests/acceptance`.
- Do not add compatibility re-export modules unless a documented caller requires one.

## Goals / Non-Goals

**Goals:**
- One documented pytest import convention without per-test `sys.path` edits.
- Domain-local Pydantic schemas imported from `backend.domains.<domain>.schemas`, preserving validation, aliases, defaults.
- Typed `add_session_header(headers, session) -> dict` preserving identity-header precedence and bearer fallback.
- Documentation and CI aligned with `backend/domains`, `backend/shared`, `backend/app`, `backend/workers`.
- Verified unified migration: compile, unit tests, Compose validation, graph refresh.

**Non-Goals:**
- Changing schema validation behavior, aliases, or generated OpenAPI schemas.
- Moving all unit tests into `backend`.
- Adding re-export modules without a documented caller.

## Decisions

### Repository-root package import convention
**Decision:** Tests import `backend.shared.securehub.*` and `backend.domains.<domain>.*` from the repository root; conftest.py sets up the import path; no test-level `sys.path` edits.
**Rationale:** Works identically in local pytest and CI without per-test path manipulation.
**Alternative considered:** A single pytest-managed source root. Rejected — repository-root package form is explicit and matches existing domain/shared layout.

### Domain-owned schemas
**Decision:** Move `LoginIn`, `PasswordChangeIn` to Authentication; `InviteIn`, `ProjectIn`, `RepositoryIn`, `RoleIn` to Projects; `ScanIn`, `ScanProfileIn` to Scans; `CommentIn`, `FindingUpdateIn` to Findings; `PreferenceIn` to Notifications; `AnalysisIn`, `ChatIn`, `AISettingsIn` to AI Analysis. Telegram schemas resolved by ownership decision (`TelegramScanIn` stays with Scans if part of scan creation API, otherwise moves to Telegram).
**Rationale:** Schemas live with their owning domain; shared infrastructure modules stay independent of domain schemas to avoid inward dependency cycles.
**Alternative considered:** Keeping all schemas in `backend/shared/securehub/models.py`. Rejected — violates domain ownership goal.

### Routing helper typing
**Decision:** `add_session_header(headers: Mapping[str, str], session: str | None) -> dict[str, str]`, preserving cookie session, bearer fallback, explicit session precedence, case-insensitive header matching, whitespace handling, and existing identity headers.
**Rationale:** Type-safe, behavior-preserving; session-to-identity mapping is security-sensitive.
**Alternative considered:** Changing the precedence model. Rejected — would alter externally visible identity mapping.

## Risks / Trade-offs

[Schema relocation changes import paths] Validation, aliases, OpenAPI schemas must not change. → Mitigation: focused schema tests asserting aliases, constraints, defaults, and invalid input; pin generated OpenAPI output.

[Telegram schema ownership] `TelegramScanIn` shared between Scans and Telegram. → Mitigation: explicitly resolve ownership; define separate boundary schemas if both domains need distinct payloads.

[Stale CI/documentation paths] Deleted entrypoints remain referenced. → Mitigation: validate all canonical compile targets; search for obsolete `backend/services` paths.

[Mixed import roots] Tests use `securehub.*` and `backend.shared.securehub.*`. → Mitigation: choose one form, apply consistently in conftest and tests, remove path manipulation.

## Migration Plan

1. Inventory test-level `sys.path` edits and `securehub.*` imports; choose repository-root package form; update conftest.py and tests; run `pytest -q tests/unit`.
2. Create `backend/domains/*/schemas.py`; move schema classes; update domain routes/services and test imports; delete `backend/shared/securehub/models.py` after migration; run `pytest -q tests/unit`; confirm no `securehub.models` imports remain.
3. Finish `add_session_header` in `backend/shared/securehub/routing.py`; add routing tests; run focused routing tests and full backend unit suite.
4. Update `.github/workflows/01-backend-validation.yml`, CONTRIBUTING.md, README.md, backend/README.md, `docs/design-docs/repository-structure.md`; replace obsolete `backend/services/*` references; update compile targets; keep `pytest -q tests/unit` as unit-test command.
5. Run `python -m py_compile` on all source roots; run `pytest -q tests/unit` and acceptance checks; validate Compose/deployment config; run `~/.local/bin/graphify update .`; run `git diff --check` and `git status --short`.

## Open Questions

None.
