FROM semgrep/semgrep:1.88.0
WORKDIR /app
RUN python3 -m pip install --no-cache-dir pika==1.4.4
COPY runtime.py securehub_messaging.py ./
COPY semgrep/worker.py ./worker.py
COPY semgrep/rules.yml /rules/rules.yml
ENTRYPOINT ["python3","/app/worker.py"]
