FROM python:3.12.16-slim-bookworm

WORKDIR /app

# Install shared dependencies
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Copy complete backend source tree
COPY backend ./backend

# Set non-root user
USER 65532:65532

# Unified entrypoint - starts the platform service
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
