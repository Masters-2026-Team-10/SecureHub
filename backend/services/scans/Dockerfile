FROM python:3.12.5-slim
WORKDIR /app
COPY shared/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY shared/securehub ./securehub
COPY services/scans/main.py .
COPY services/scans/routes.py ./routes.py
COPY services/scans/scans_service.py ./scans_service.py
COPY services/scans/orchestration.py ./orchestration.py
COPY services/scans/workers ./workers
USER 65532:65532
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
