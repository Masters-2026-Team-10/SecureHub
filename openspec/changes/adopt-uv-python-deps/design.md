# Design

## Context

See `proposal.md` for motivation. Current state:
- Backend uses `backend/requirements.txt` (14 runtime deps) and `backend/requirements-dev.txt` (adds pytest)
- CI (`.github/workflows/01-ci.yml`): `actions/setup-python@v7` with pip cache; `pip install -r backend/requirements-dev.txt`
- Docker (`backend/Dockerfile`): `pip install --no-cache-dir -r requirements.txt`
- Python 3.12 pinned in Docker base image (`python:3.12.16-slim-bookworm`) and CI (`python-version: "3.12"`)

## Goals / Non-Goals

**Goals:**
- Single source of truth for Python dependencies (`pyproject.toml` + `uv.lock`)
- Reproducible installs across local dev, CI, and production Docker builds via `uv sync --frozen`
- Faster dependency resolution and installation in CI and Docker builds
- Dependency groups to separate runtime vs. dev dependencies
- Minimal production Docker image (no dev deps, no project install)

**Non-Goals:**
- Changing Python version (stays 3.12)
- Migrating scanner worker Dockerfiles (they use isolated `--target` installs; remain on pip)
- Migrating frontend npm dependency management
- Changing Docker Compose orchestration
- Adding new runtime dependencies

## Decisions

### 1. Use `pyproject.toml` with `[project]` and `[dependency-groups]`

**Rationale:** This is the modern, standards-based approach (PEP 621, PEP 735). uv natively supports dependency groups for separating runtime and dev dependencies.

**Alternative considered:** Keep separate `requirements.txt` / `requirements-dev.txt` and use `uv pip install -r`. Rejected because it doesn't consolidate configuration or provide a lockfile.

### 2. Commit `uv.lock` to the repository

**Rationale:** Ensures reproducible builds everywhere. CI and Docker use `--frozen` to fail if lockfile is out of sync. This is the same pattern as `package-lock.json` for npm.

**Alternative considered:** Generate lockfile in CI only. Rejected because it defeats reproducibility — developers and CI would resolve differently.

### 3. CI: Use `astral-sh/setup-uv@v4` action

**Rationale:** Official uv setup action; handles caching automatically; faster than pip cache.

**CI job changes:**
- `backend-validation`: `uv sync --frozen --group dev` (installs runtime + dev deps)
- `alembic-migrations`: `uv sync --frozen --no-dev` (installs only runtime deps)

**Alternative considered:** Install uv via `pip install uv` in the job. Rejected — slower, no built-in caching.

### 4. Docker: Install uv in base image, use `uv sync --frozen --no-install-project --no-dev`

**Rationale:**
- `--frozen`: Fail if lockfile out of sync
- `--no-install-project`: Don't install the project itself (backend/ is copied separately; we only need deps)
- `--no-dev`: Exclude dev dependencies for smaller production image

**Dockerfile changes:**
```dockerfile
FROM python:3.12.16-slim-bookworm
RUN pip install uv
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock .
RUN uv sync --frozen --no-install-project --no-dev
COPY backend ./backend
# ... rest unchanged
```

**Alternative considered:** Use `ghcr.io/astral-sh/uv:latest` as base image. Rejected — adds ~100MB; installing uv via pip in slim image is smaller.

### 5. Dependency group names: `dev` for development, implicit for runtime

**Rationale:** `[project.dependencies]` is the default runtime group. `[dependency-groups]` defines `dev = ["pytest", ...]`. Clear, minimal, follows uv conventions.

### 6. Local developer workflow: `uv sync` (installs all groups by default)

**Rationale:** Simple, installs everything needed for development. Developers run `uv sync` once after cloning.

**Alternative considered:** `uv sync --group dev`. Rejected — `uv sync` without args installs all groups, which is the desired default for local dev.

## Risks / Trade-offs

| Risk | Mitigation |
|------|------------|
| uv not installed on developer machines | Document in setup docs; `pip install uv` is one command |
| Lockfile drift between local and CI | CI uses `--frozen`; fails fast if out of sync |
| Docker build cache invalidation on lockfile change | Expected — lockfile changes should rebuild deps layer |
| Dependency resolution differences (uv vs pip) | uv uses same resolution algorithm (pubgrub); existing exact pins (`==`) ensure identical results |
| CI cache key changes | `setup-uv` handles caching; cache key includes `uv.lock` hash |
| Scanner workers still use pip | Out of scope per proposal; they use isolated `--target` installs that uv doesn't directly replace |

## Migration Plan

1. **Create `backend/pyproject.toml`** with `[project]` metadata, `dependencies` (from `requirements.txt`), and `[dependency-groups].dev` (from `requirements-dev.txt`)
2. **Run `uv lock`** in `backend/` to generate `uv.lock`; commit both files
3. **Update CI** (`.github/workflows/01-ci.yml`):
   - Add `astral-sh/setup-uv@v4` step
   - Replace `pip install` with `uv sync --frozen --group dev` (backend-validation)
   - Replace `pip install` with `uv sync --frozen --no-dev` (alembic-migrations)
4. **Update `backend/Dockerfile`**:
   - Install uv via pip
   - Copy `pyproject.toml` and `uv.lock`
   - Run `uv sync --frozen --no-install-project --no-dev`
5. **Delete** `backend/requirements.txt` and `backend/requirements-dev.txt`
6. **Update documentation** (README, setup scripts) to reference `uv sync`
7. **Verify** in CI: all stages pass, Docker image builds, local `uv sync` works

## Open Questions

- None — all decisions are resolved based on uv best practices and current codebase patterns.