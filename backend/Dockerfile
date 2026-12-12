FROM python:3.12.16-slim-bookworm

WORKDIR /app

# Install shared dependencies
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Workflow 09 passes the build date, so this layer misses the build cache
# once a day and takes security updates published since the last build.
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
