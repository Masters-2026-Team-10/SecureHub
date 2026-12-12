FROM python:3.12.16-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY egress_proxy.py /app/egress_proxy.py
USER 10001:10001
EXPOSE 3128
ENTRYPOINT ["python", "/app/egress_proxy.py"]
