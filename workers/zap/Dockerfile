FROM ghcr.io/zaproxy/zaproxy:stable
USER root
COPY worker.py /worker.py
RUN mkdir -p /zap/wrk && chown -R zap:zap /zap/wrk
USER zap
ENTRYPOINT ["python3","/worker.py"]
