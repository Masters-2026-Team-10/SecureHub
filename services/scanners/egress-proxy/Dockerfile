FROM python:3.12.16-slim-bookworm

# Refresh Debian packages when workflow 09 changes the build date.
ARG OS_UPDATES_DATE
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY egress_proxy.py /app/egress_proxy.py
USER 10001:10001
EXPOSE 3128
ENTRYPOINT ["python", "/app/egress_proxy.py"]
