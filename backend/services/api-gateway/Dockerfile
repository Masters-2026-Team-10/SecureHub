FROM python:3.12.5-slim
WORKDIR /app
COPY services/api-gateway/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services/api-gateway/main.py .
COPY shared/securehub ./securehub
USER 65532:65532
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000"]
