# Proposal

## Why

The backend currently uses pip and multiple `requirements.txt` files to manage runtime and development dependencies. Dependency installation is configured independently across local development, GitHub Actions and Docker builds. This creates duplicated configuration and makes dependency consistency harder to enforce. Adopting **uv** as the standard Python project and dependency management tool will provide reproducible dependency resolution across developers, CI and production; faster dependency resolution and installation; consolidated dependency definitions; improved security governance through better dependency inventory; and simplified developer onboarding.

## What Changes

- **New**: `backend/pyproject.toml` as the canonical project and dependency configuration with dependency groups for `runtime` and `dev` dependencies
- **New**: `backend/uv.lock` to record resolved dependency versions (committed to repo)
- **Modified**: `.github/workflows/01-ci.yml` — replace pip-based install steps with `uv sync` using `--frozen` for reproducibility
- **Modified**: `backend/Dockerfile` — use `uv sync --frozen --no-install-project --no-dev` for production builds
- **Modified**: Local developer setup documentation — reference `uv sync` for environment setup
- **Removed**: `backend/requirements.txt` and `backend/requirements-dev.txt` (replaced by pyproject.toml)

**Breaking Changes**: None — runtime behavior is unchanged; only the dependency management tooling changes.

## Capabilities

### New Capabilities

*(none — this is a tooling/refactoring change with no new product capabilities)*

### Modified Capabilities

*(none — no existing capability requirements are changing)*

**Note**: This change uses `skip_specs: true` in its `.openspec.yaml` because it is a pure developer-tooling refactoring with no product behavior changes. The spec-driven schema requires at least one capability delta or the skip flag; no capability is appropriate here.

## Impact

**Affected code:**
- `backend/` — new `pyproject.toml`, `uv.lock`; removal of `requirements*.txt`
- `.github/workflows/01-ci.yml` — backend-validation and alembic-migrations jobs
- `backend/Dockerfile` — production image build
- Documentation/scripts referencing local Python environment setup

**Dependencies:**
- Adds `uv` as a required tool for developers and CI (installable via `pip install uv` or `astral-sh/setup-uv` action)
- Python version remains 3.12 (pinned in Docker base image and CI)

**Systems:**
- GitHub Actions CI pipeline (workflow 01)
- Docker image builds (workflow 04 release builds backend image)
- Local developer workflows

**Out of scope (unchanged):**
- Frontend npm dependency management (`frontend/web/`)
- Scanner worker Dockerfiles (`services/scanners/*/Dockerfile`)
- Docker Compose orchestration (`infrastructure/compose.yml`, `infrastructure/local/compose.yml`)