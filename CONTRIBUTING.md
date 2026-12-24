# Contributing to SecureHub

All contributors—including maintainers, students, external collaborators, and coding agents—must follow the repository's [SecureHub engineering standards](.apm/skills/securehub-engineering-standards/SKILL.md).

Read the main skill before changing code and then read only the references relevant to the change:

- [Object-oriented and domain design](.apm/skills/securehub-engineering-standards/references/object-oriented-design.md)
- [Python and FastAPI](.apm/skills/securehub-engineering-standards/references/python-backend.md)
- [TypeScript and React](.apm/skills/securehub-engineering-standards/references/typescript-react.md)
- [Visual design (login is the source of truth for later pages)](.apm/skills/securehub-visual-design/SKILL.md)
- [Frontend rules](.apm/skills/securehub-frontend/SKILL.md), with page-specific rules in its [`references/pages.md`](.apm/skills/securehub-frontend/references/pages.md)
- [Services, security, observability, and testing](.apm/skills/securehub-engineering-standards/references/services-security-testing.md)
- [Pull-request handoff and review updates](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md)

## Required workflow

1. Start from an up-to-date branch and keep each change focused on one purpose.
2. Identify the owning service and preserve its authorization and data-ownership boundaries.
3. Add or update tests for changed behavior, including negative authorization and validation paths when relevant.
4. Update contracts and documentation when behavior, configuration, commands, or service ownership changes.
5. Run the applicable local checks before opening a pull request.
6. Complete the pull-request checklist honestly. Document checks that could not be run and why.
7. Obtain review before merging. Security-sensitive changes require a reviewer other than the author.

Use the PR template for the initial description. After pushing substantial follow-up changes to an existing PR, add a top-level Conversation comment covering the new changes, checks rerun, risks, and reviewer focus. Reply to inline review questions in their own threads. Verify the posted link before reporting that the handoff is complete. See the [PR handoff standard](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md).

## Local quality checks

Backend changes:

```bash
python3.12 -m py_compile backend/main.py backend/app/*.py backend/domains/*/*.py backend/shared/securehub/*.py backend/workers/*/*.py services/scanners/*/worker.py
python3.12 -m pytest -q tests/unit
```

Backend unit tests stay under `tests/unit` while they span multiple backend domains and infrastructure; frontend unit tests remain under `frontend/web/tests/unit`, and running-stack tests under `tests/acceptance`. The other test folders:

| Folder | What | Runs |
|---|---|---|
| `tests/integration/` | Alembic migrations on an empty PostgreSQL; API tests against a real PostgreSQL (planned, see its README) | CI Stage 3 |
| `tests/load/` | k6 load and stress | by hand |
| `tests/dast/` | ZAP against the local stack | by hand |
| `tests/kubernetes/` | read-only root filesystem check on a local Kubernetes cluster | by hand |
| `tests/prod-validation/` | checks of a deployed environment: infrastructure audit, backup drill, egress probe, chaos, signed-in ZAP (by hand); browser smoke and journey (Playwright, workflow 04 after each deploy) | by hand and workflow 04 |
| `frontend/web/tests/e2e/` | Playwright against the local stack | CI |

The browser specs in `tests/prod-validation/` run with `frontend/web/playwright.live.config.ts`, which points Node at `frontend/web/node_modules` for `@playwright/test`; `npm run typecheck`, `lint` and `format:check` in `frontend/web` cover them.

Recorded results go to `test-results/<phase>/`, in folders that follow the test folders (see `test-results/README.md`).

Frontend changes:

```bash
npm ci --ignore-scripts --prefix frontend/web
npm audit --omit=dev --prefix frontend/web
npm run format:check --prefix frontend/web
npm run lint --prefix frontend/web
npm run typecheck --prefix frontend/web
npm test --prefix frontend/web
npm run build --prefix frontend/web
```

Read the scoped [frontend instructions](frontend/web/AGENTS.md), the [TypeScript/React reference](.apm/skills/securehub-engineering-standards/references/typescript-react.md), and the [visual design skill](.apm/skills/securehub-visual-design/SKILL.md) before modifying the web application. Run `npm run format --prefix frontend/web` on changed frontend files before the checks above.

Cross-service, database, scanner, authentication, or workflow changes:

```bash
./scripts/local_setup/securehub local up
./scripts/local_setup/securehub local test
```

Repository standards validation:

```bash
./scripts/validate-engineering-standards.sh
```

CI repeats these checks. A pull request is not ready to merge while required checks fail.

## Review expectations

Reviewers verify behavior as well as style. In particular, confirm:

- the design is understandable and no larger than necessary;
- SOLID or object-oriented patterns represent real stable boundaries rather than ceremonial classes;
- authentication, authorization, input validation, redaction, and least privilege remain enforced server-side;
- API, scanner, and event contracts remain compatible or are intentionally versioned;
- failure states are visible and actionable without exposing secrets;
- tests demonstrate the behavior and defect regression;
- UI changes are accessible, responsive, and usable with realistic data.

Do not merge secrets, `.env` files, generated dependencies, local databases, scanner artifacts, or intentionally vulnerable fixture code outside `fixtures/`.
