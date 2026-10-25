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
7. Obtain review before merging. Security-sensitive changes require a reviewer other than the author. The automated AI PR comment is advisory context for reviewers; it is not an approval and does not replace this checklist.

Use the PR template for the initial description. After pushing substantial follow-up changes to an existing PR, add a top-level Conversation comment covering the new changes, checks rerun, risks, and reviewer focus. Reply to inline review questions in their own threads. A push updates the automated AI review comment; it does not post the author handoff comment. Verify the posted link before reporting that the handoff is complete. See the [PR handoff standard](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md).

## Local quality checks

Backend changes:

```bash
python3.12 -m py_compile backend/main.py backend/app/*.py backend/domains/*/*.py backend/shared/securehub/*.py backend/workers/*/*.py services/scanners/*/worker.py
python3.12 -m pytest -q tests/unit
```

Backend unit tests stay under `tests/unit` while they span multiple backend domains and infrastructure; frontend unit tests remain under `frontend/web/tests/unit`, and running-stack tests under `tests/acceptance`.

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

Non-draft pull requests from this repository receive one sticky AI review comment covering Summary, Changes and dependencies, Verification, Risks and rollback, and Authors. Configure `GEMINI_API_KEY` (or `GROQ_API_TOKEN` / `OPENAI_API_KEY`) as a repository secret so the `SecureHub 7 - AI pull request review` workflow can call a model. Gemini is used when its secret is set and can review a full diff; Groq's free tier stays limited to about 100 diff lines. The comment is updated in place on later pushes; it is not a required status check.
