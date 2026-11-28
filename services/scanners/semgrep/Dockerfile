FROM semgrep/semgrep:1.88.0
WORKDIR /app
RUN python3 -m pip install --no-cache-dir pika==1.4.4 \
    opentelemetry-sdk==1.45.2 opentelemetry-exporter-otlp-proto-http==1.45.2
COPY runtime.py securehub_messaging.py scanner_telemetry.py ./
COPY semgrep/worker.py ./worker.py
COPY semgrep/rules/securehub/ /rules/securehub/
COPY semgrep/rules/gitlab/ /rules/gitlab/
COPY semgrep/rules/gitlab/GITLAB-LICENSE.txt semgrep/rules/gitlab/APACHE-2.0-LICENSE.txt /licenses/
ENTRYPOINT ["python3","/app/worker.py"]
