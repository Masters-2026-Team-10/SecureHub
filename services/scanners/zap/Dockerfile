FROM ghcr.io/zaproxy/zaproxy:stable
USER root
# The stable tag lags Debian security fixes; take them at build time.
# Workflow 09 passes the build date: the first build on a new date reruns this
# step instead of reusing a cached one, so it takes newer security updates.
ARG OS_UPDATES_DATE
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
# Keep the dependency outside Debian's externally managed system Python. The base
# upgrades pip, whose vendored setuptools 70.3.0 Trivy flags (CVE-2025-47273);
# nothing runs pip afterwards, so it is removed and Debian's pip remains.
RUN python3 -m pip install --no-cache-dir --target=/opt/securehub-python pika==1.4.4 \
    opentelemetry-sdk==1.45.2 opentelemetry-exporter-otlp-proto-http==1.45.2 \
    && mkdir -p /zap/wrk && chown -R zap:zap /zap/wrk \
    && python3 -m pip uninstall -y --break-system-packages pip
# Keep the database add-on required by the spider, but update its bundled
# Jackson libraries until upstream ships the fix.
RUN --mount=type=bind,source=zap/build/patch_database_jackson.py,target=/tmp/patch_database_jackson.py \
    python3 /tmp/patch_database_jackson.py
# Install the passive beta rules during image build, where network access is
# available. Scanner jobs run with ZAP silent mode and cannot reach the public
# add-on marketplace from the restricted execution network.
USER zap
RUN /zap/zap.sh -cmd -addonupdate -addoninstall pscanrulesBeta
USER root
ENV PYTHONPATH=/opt/securehub-python
WORKDIR /app
COPY runtime.py securehub_messaging.py scanner_telemetry.py ./
COPY zap/worker.py ./worker.py
USER zap
ENTRYPOINT ["python3","/app/worker.py"]
