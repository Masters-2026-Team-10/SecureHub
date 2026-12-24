FROM python:3.12.16-slim-bookworm

# Install uv in the base image; uv is needed for the locked dependency sync.
RUN pip install uv==0.12.13

WORKDIR /app

# Copy the canonical project definition and lockfile before any source.
COPY backend/pyproject.toml backend/uv.lock ./
# Install only the locked runtime dependencies, without the project itself.
RUN uv sync --locked --no-install-project --no-dev

# Make the uv-managed virtual environment's python available to later steps.
ENV PATH="/app/.venv/bin:${PATH}"

# Workflow 04 passes the build date: the first build on a new date reruns this
# step instead of reusing a cached one, so it takes newer security updates.
ARG OS_UPDATES_DATE
RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Copy complete backend source tree
COPY backend ./backend

# Set non-root user
USER 65532:65532

# Unified entrypoint - starts the platform service
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
