FROM python:3.12.5-slim
WORKDIR /app
COPY shared/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY shared/securehub_app.py .
COPY shared/securehub/legacy_app.py ./securehub/legacy_app.py
COPY shared/securehub ./securehub
COPY services/notifications/main.py .
COPY services/notifications/routes.py ./routes.py
COPY services/notifications/notifications_service.py ./notifications_service.py
USER 65532:65532
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
