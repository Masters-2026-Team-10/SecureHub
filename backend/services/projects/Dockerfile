FROM python:3.12.5-slim
WORKDIR /app
COPY shared/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY shared/securehub ./securehub
COPY services/projects/main.py .
COPY services/projects/routes.py ./routes.py
COPY services/projects/project_service.py ./project_service.py
COPY services/projects/service_health.py ./service_health.py
USER 65532:65532
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
