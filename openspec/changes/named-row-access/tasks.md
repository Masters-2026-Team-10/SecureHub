# Tasks

Dependencies: 1 must complete before any file in group 2, because the row factory in 1.2 is what makes named access available. Group 2 tasks are independent of each other and land in descending positional-read order per design D4. Group 3 runs after group 2 has cleared the files it is meant to police.

## 1. Boundary and driver

- [x] 1.1 Confirm `row_factory` is accepted by `psycopg.connect()` in the pinned `psycopg[binary]==3.2.1` (install the pinned version and inspect the signature); if it is absent, adopt the `cursor.row_factory` fallback recorded in design D1's risk before any other task proceeds
- [x] 1.2 Set `row_factory=namedtuple_row` in `backend/shared/securehub/database.py:connect()` and verify the unchanged suite still passes with `pytest -q tests/unit`, since `Row` keeps positional access working
- [x] 1.3 Write a boundary test in `tests/unit/test_backend_modules.py` that asserts a returned row supports both `row.severity` and `row[0]`, and verify it passes against the local PostgreSQL from `infrastructure/local/compose.yml`
- [x] 1.4 Prove the duplicate-name enforcement claimed in design D1 by running `findings_service.governance()`'s five unaliased `count` sub-selects against the local PostgreSQL and verify it raises `DataError: Encountered duplicate field name` rather than returning one collapsed value

## 2. Convert query result handling (one commit per file)

- [x] 2.1 Convert `backend/domains/ai_analysis/ai_service.py` (18 fetch, 74 positional reads, 49 mapping sites) to named access with aliased projections, and verify by adding the row-level tests this file currently lacks — `tests/unit/test_ai_service.py` only mocks `httpx` and environment, so no test exercises a single one of these rows
- [x] 2.2 Convert `backend/domains/telegram/telegram_service.py` (21 fetch, 73 positional reads) and verify with `pytest -q tests/unit/test_telegram_service.py` after replacing its two positional `rows=`/`row=` fixtures with named ones
- [x] 2.3 Convert `backend/domains/findings/findings_service.py` (12 fetch, 51 positional reads, 38 mapping sites) including the `project_insights()` and `governance()` aggregate aliases, and verify by extending `tests/unit/test_findings_service.py` to assert every projected key rather than the current 2 of 10
- [x] 2.4 Convert `backend/domains/projects/routes.py` (18 fetch, 49 positional reads, SQL inlined in handlers stays in place per non-goal) and verify with `pytest -q tests/unit/test_projects_service.py tests/unit/test_unified_routes.py`
- [x] 2.5 Convert `backend/domains/scans/orchestration.py` (17 fetch, 25 positional reads) and verify that the `FOR UPDATE OF j,s SKIP LOCKED`, `RETURNING` and `ON CONFLICT DO NOTHING` statements are byte-identical apart from added aliases, by diffing captured statements in `tests/unit/test_scans_service.py`
- [x] 2.6 Convert `backend/domains/scans/scans_service.py` (8 fetch, 16 positional reads, 13 mapping sites) and verify with `pytest -q tests/unit/test_scans_service.py`
- [x] 2.7 Convert `backend/domains/notifications/notifications_service.py` (4 fetch, 18 positional reads, 12 mapping sites) and verify by giving its four positional fixtures names, then `pytest -q tests/unit/test_notifications_service.py`
- [x] 2.8 Convert the coupled authentication path in one commit — `backend/domains/authentication/auth_service.py` (14 positional reads), `backend/domains/authentication/routes.py` (9), `backend/shared/securehub/security.py` (3 fetch, 8) — and verify with `pytest -q tests/unit/test_authentication_service.py`, keeping the `tuple[Any, str]` actor/membership contract its callers depend on
- [x] 2.9 Convert the remaining sites — `scans/routes.py`, `projects/project_service.py`, `findings/findings_consumer.py`, `ai_analysis/routes.py`, `scans/workers/outbox_relay.py`, `shared/securehub/validation.py` — and verify with `pytest -q tests/unit`

## 3. Guard the convention

- [x] 3.1 Add `scripts/validate-row-access.sh` in the idiom of `scripts/validate-engineering-standards.sh`, rejecting a numeric subscript applied to a `fetchone()`/`fetchall()` result and flagging a projected column with a mangled name; verify it fails against a deliberately reintroduced `row[0]` and passes against the converted tree
- [x] 3.2 Wire the new check into `.github/workflows/01-backend-validation.yml` next to the existing `pytest` and `validate-engineering-standards.sh` steps, and verify it executes in a dry-run of that job's step list
- [x] 3.3 Record the named-row-access convention in the skill source `.apm/skills/securehub-engineering-standards/references/python-backend.md` beside the existing parameterised-SQL rule, then run `~/.local/bin/apm install` and verify `apm audit` reports no drift, committing source and deployed copies together per `AGENTS.md`

## 4. Integration verification

- [x] 4.1 Run `./scripts/validate-engineering-standards.sh` and `pytest -q tests/unit` and verify zero positional row reads remain across the 15 files, cross-checking with `grep -E "\b(row|rows|counts|previous)\[[0-9]+\]" backend` (178 tests pass, grep returns nothing, `validate-row-access.sh` passes; `validate-engineering-standards.sh` fails only on the git-ignored `openspec-*` skill folders the OpenSpec CLI installed into `.apm/skills` in this worktree, never on a `securehub-*` skill, and the same checks pass when restricted to the tracked skills)
- [x] 4.2 Bring up the local stack and exercise the converted read paths end to end (`GET /api/v1/projects/{project}/dashboard`, the findings list, insights and governance endpoints) and verify each response is field-for-field identical to a baseline captured before task 2.1 started (baseline = `8d123b0`, the commit before the `namedtuple_row` boundary landed, run as `securehub-platform:baseline` on the `securehub_control` network against the same PostgreSQL with the same environment as the `platform` service; after seeding a scan, a finding with ACCEPTED→NEEDS_REVIEW transitions, a GitHub repository and a weekly scan profile, 14 read endpoints — projects, dashboard, findings, insights, governance, scan-profiles, scans, analyses, ai-status, conversations, project and global security documents, auth/me, notifications — returned byte-identical bodies; only a fresh login token and its expiry differ. Note: the intermediate commit `bd38b91`, where `namedtuple_row` was set with conversions still pending, 500s on insights, governance and scan-profiles with `ValueError: Encountered duplicate field name`, which is design D2's alias requirement confirmed at runtime)
- [x] 4.3 Run `tests/acceptance/run.sh` against the local stack and verify the demo sign-in, project, scan and findings flows still pass (`docker compose run --rm acceptance` → "Baseline acceptance: PASS" against both the empty demo database and the seeded one; the only `curl` errors it prints are its own expected 400/401 SSRF and authorization assertions)

## Workflow follow-up

- Open the pull request per `.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md`, linking #54 and noting that #40 was split into #54 and #55.
- Archive the change with `/openspec-archive-change` after review requirements are satisfied.
- #55 (Alembic) is intentionally not covered by any task here; the real-PostgreSQL evidence produced by tasks 1.3 and 1.4 is the seed for the test harness #55 will need.
