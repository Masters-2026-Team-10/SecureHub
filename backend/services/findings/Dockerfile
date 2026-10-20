FROM python:3.12.5-slim
WORKDIR /app
COPY shared/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY shared/securehub ./securehub
COPY services/findings/main.py .
COPY services/findings/routes.py ./routes.py
COPY services/findings/findings_service.py ./findings_service.py
COPY services/findings/findings_consumer.py ./findings_consumer.py
USER 65532:65532
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
