FROM semgrep/semgrep:1.88.0
WORKDIR /app
RUN python3 -m pip install --no-cache-dir pika==1.4.4
COPY services/scanners/runtime.py services/scanners/securehub_messaging.py ./
COPY services/scanners/semgrep/worker.py ./worker.py
COPY services/scanners/semgrep/rules/securehub/ /rules/securehub/
COPY services/scanners/semgrep/rules/gitlab/ /rules/gitlab/
COPY services/scanners/semgrep/rules/gitlab/GITLAB-LICENSE.txt services/scanners/semgrep/rules/gitlab/APACHE-2.0-LICENSE.txt /licenses/
ENTRYPOINT ["python3","/app/worker.py"]
