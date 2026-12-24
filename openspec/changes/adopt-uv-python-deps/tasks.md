# Tasks

## 1. Create pyproject.toml and uv.lock

- [x] 1.1 Create `backend/pyproject.toml` with project metadata, `dependencies` (from `requirements.txt`), and `[dependency-groups].dev` (from `requirements-dev.txt`) — verify file parses with `uv tree`
- [x] 1.2 Run `uv lock` in `backend/` to generate `uv.lock` — verify `uv.lock` is created and contains all 14 runtime + 1 dev dependency
- [x] 1.3 Verify `uv sync --frozen` works in clean environment — run in temp directory, confirm all deps install correctly

## 2. Update CI workflow (01-ci.yml)

- [x] 2.1 Add `astral-sh/setup-uv@v4` step before backend jobs — verify uv is available in subsequent steps
- [x] 2.2 Update `backend-validation` job: replace `pip install -r backend/requirements-dev.txt` with `uv sync --frozen --group dev` — verify CI passes and pytest runs
- [x] 2.3 Update `alembic-migrations` job: replace `pip install -r backend/requirements.txt` with `uv sync --frozen --no-dev` — verify migrations run successfully
- [x] 2.4 Remove `cache: pip` and `cache-dependency-path` from both jobs (uv handles caching) — verify CI cache works with uv lockfile

## 3. Update backend Dockerfile

- [x] 3.1 Add `RUN pip install uv` after base image — verify uv is available in build
- [x] 3.2 Copy `backend/pyproject.toml` and `backend/uv.lock` before source — verify files present in build context
- [x] 3.3 Replace `pip install -r requirements.txt` with `uv sync --frozen --no-install-project --no-dev` — verify production image builds and runs
- [x] 3.4 Remove `COPY backend/requirements.txt .` — verify no reference to old requirements files

## 4. Clean up old requirements files

- [x] 4.1 Delete `backend/requirements.txt` — verify no references remain in codebase
- [x] 4.2 Delete `backend/requirements-dev.txt` — verify no references remain in codebase

## 5. Update documentation and local setup

- [x] 5.1 Update any README or setup docs referencing `pip install -r requirements*.txt` to use `uv sync` — verify documented commands work
- [x] 5.2 Check `scripts/local_setup/securehub` for any pip references — update if needed (currently only generates .env, doesn't install deps)

## 6. Integration verification

- [ ] 6.1 Run full CI pipeline locally or via push — verify all stages pass (lint, backend-validation, alembic-migrations, security-scan, semgrep, frontend-build, local-acceptance)
- [ ] 6.2 Build backend Docker image locally — verify `docker build -f backend/Dockerfile .` succeeds and image runs
- [ ] 6.3 Verify local developer workflow: `cd backend && uv sync` installs all deps, `uv run --project backend pytest -q tests/unit` runs from the repository root, and `alembic upgrade head` works; update CONTRIBUTING.md with the root-level command before marking verified

## Workflow follow-up

- Archive the change after implementation is complete and verified.
- Verify the archived result.