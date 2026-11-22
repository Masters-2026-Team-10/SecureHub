# Tasks

## 1. Import and test conventions

- [ ] 1.1 Inventory all test-level `sys.path` edits and imports using both `securehub.*` and `backend.shared.securehub.*`; record the full list before making changes
- [ ] 1.2 Choose the repository-root package import form (`backend.shared.securehub.*`); apply consistently in `tests/conftest.py` and test modules; remove test-level path manipulation and obsolete dynamic gateway imports
- [ ] 1.3 Run `pytest -q tests/unit` from the repository root; confirm all imports pass without per-test `sys.path` changes

## 2. Move request schemas to domain packages

- [ ] 2.1 Create `backend/domains/authentication/schemas.py` (`LoginIn`, `PasswordChangeIn`), `backend/domains/projects/schemas.py` (`InviteIn`, `ProjectIn`, `RepositoryIn`, `RoleIn`), `backend/domains/scans/schemas.py` (`ScanIn`, `ScanProfileIn`), `backend/domains/findings/schemas.py` (`CommentIn`, `FindingUpdateIn`), `backend/domains/notifications/schemas.py` (`PreferenceIn`), `backend/domains/ai_analysis/schemas.py` (`AnalysisIn`, `ChatIn`, `AISettingsIn`), and `backend/domains/telegram/schemas.py` if Telegram owns Telegram request schemas
- [ ] 2.2 Decide `TelegramScanIn` ownership: keep with Scans if part of scan creation API, or move to Telegram if only the Telegram adapter input; define separate boundary schemas if both domains need distinct payloads
- [ ] 2.3 Update all backend and `tests/unit` imports that referenced `backend/shared/securehub/models.py`; delete `backend/shared/securehub/models.py` after all imports are migrated
- [ ] 2.4 Add or update tests asserting aliases, constraints, defaults, and representative invalid input for migrated schemas; run `pytest -q tests/unit`; confirm no imports of `securehub.models` or `backend.shared.securehub.models` remain

## 3. Routing helper and focused tests

- [ ] 3.1 Modify `backend/shared/securehub/routing.py` to add typed `add_session_header(headers: Mapping[str, str], session: str | None) -> dict[str, str]`, preserving cookie session, bearer fallback, explicit session precedence, case-insensitive header matching, whitespace handling, and existing identity headers
- [ ] 3.2 Add tests for cookie session, bearer fallback, explicit session precedence, `x-demo-user` header with different casing, empty/whitespace bearer values, and unrelated headers; create or modify `tests/unit/test_routing.py` or `tests/unit/test_platform.py`
- [ ] 3.3 Run focused routing tests and the full `pytest -q tests/unit` suite; confirm no regressions

## 4. Align documentation and CI

- [ ] 4.1 Update `.github/workflows/01-backend-validation.yml` compile targets to cover `backend/domains`, `backend/shared`, `backend/app`, `backend/workers`; keep `pytest -q tests/unit` as the unit-test command
- [ ] 4.2 Update `CONTRIBUTING.md`, `README.md`, `backend/README.md`, `docs/design-docs/repository-structure.md` to name `backend/domains`, `backend/shared`, `backend/app`, `backend/workers`; retain `services/scanners` paths
- [ ] 4.3 Replace obsolete `backend/services/*` references and removed per-service API entrypoint references; label historical references as such
- [ ] 4.4 Document that backend unit tests stay at root while spanning multiple domains; frontend unit tests remain under `frontend/web/tests/unit`; running-stack tests under `tests/acceptance`
- [ ] 4.5 Search docs, workflows, scripts, Compose files, and deployment definitions for obsolete source paths and launcher targets; confirm none remain in active references

## 5. Verify unified migration and refresh graph

- [ ] 5.1 Run `python -m py_compile` against all current Python source roots using the updated CI command; confirm no compile errors
- [ ] 5.2 Run `pytest -q tests/unit` and relevant acceptance checks for unified API routes and worker launch configuration; confirm test count matches baseline
- [ ] 5.3 Validate Compose/deployment configuration and launcher syntax using existing CI-equivalent commands
- [ ] 5.4 Run `~/.local/bin/graphify update .`; inspect `git diff --check` and `git status --short` to confirm graph and doc changes are included without disturbing unrelated work
- [ ] 5.5 Confirm API paths, schemas, database ownership, worker process boundaries, and test commands agree with `docs/design-docs/architecture-diagrams/05-logical-architecture.md`
