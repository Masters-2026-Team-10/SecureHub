FROM ghcr.io/zaproxy/zaproxy:stable
USER root
# Keep the dependency outside Debian's externally managed system Python.
RUN python3 -m pip install --no-cache-dir --target=/opt/securehub-python pika==1.4.4 && mkdir -p /zap/wrk && chown -R zap:zap /zap/wrk
ENV PYTHONPATH=/opt/securehub-python
WORKDIR /app
COPY runtime.py securehub_messaging.py ./
COPY zap/worker.py ./worker.py
USER zap
ENTRYPOINT ["python3","/app/worker.py"]
