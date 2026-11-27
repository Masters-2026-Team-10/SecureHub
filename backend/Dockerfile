FROM python:3.12.5-slim

WORKDIR /app

# Install shared dependencies
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Copy complete backend source tree
COPY backend ./backend

# Copy entrypoint script
COPY backend/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Entrypoint runs migrations at container startup, then starts server
ENTRYPOINT ["/docker-entrypoint.sh"]
