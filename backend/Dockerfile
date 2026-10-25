FROM python:3.12.5-slim

WORKDIR /app
ENV PYTHONPATH=/app/shared:/app/services/scans:/app/services/findings

# Install shared dependencies
COPY backend/shared/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Copy shared securehub package
COPY backend/shared/securehub ./shared/securehub

# Copy all service code
COPY backend/services/ai-analysis/ ./services/ai-analysis/
COPY backend/services/authentication/ ./services/authentication/
COPY backend/services/findings/ ./services/findings/
COPY backend/services/notifications/ ./services/notifications/
COPY backend/services/projects/ ./services/projects/
COPY backend/services/scans/ ./services/scans/
COPY backend/services/telegram/ ./services/telegram/

# Copy unified entrypoint
COPY backend/main.py .

# Set non-root user
USER 65532:65532

# Unified entrypoint - starts the platform service
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
