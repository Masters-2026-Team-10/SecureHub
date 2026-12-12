FROM semgrep/semgrep:1.187.0
WORKDIR /app
# The image lags Alpine security fixes, and Semgrep pins mcp 1.29.0 (CVE-2026-115563,
# fixed in 1.30.0); mcp serves only `semgrep mcp`, which the worker never runs.
# Workflow 09 passes the build date: the first build on a new date reruns this
# step instead of reusing a cached one, so it takes newer security updates.
ARG OS_UPDATES_DATE
RUN apk upgrade --no-cache && \
    python3 -m pip install --no-cache-dir --break-system-packages --no-deps mcp==1.30.0
# The image's Python is externally managed; keep our dependencies beside it.
RUN python3 -m pip install --no-cache-dir --target=/opt/securehub-python pika==1.4.4 \
    opentelemetry-sdk==1.45.2 opentelemetry-exporter-otlp-proto-http==1.45.2
ENV PYTHONPATH=/opt/securehub-python
COPY runtime.py securehub_messaging.py scanner_telemetry.py ./
COPY semgrep/worker.py ./worker.py
COPY semgrep/rules/securehub/ /rules/securehub/
COPY semgrep/rules/gitlab/ /rules/gitlab/
COPY semgrep/rules/gitlab/GITLAB-LICENSE.txt semgrep/rules/gitlab/APACHE-2.0-LICENSE.txt /licenses/
ENTRYPOINT ["python3","/app/worker.py"]
