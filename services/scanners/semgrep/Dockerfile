FROM semgrep/semgrep:1.88.0
WORKDIR /app
RUN python3 -m pip install --no-cache-dir pika==1.4.4
COPY runtime.py securehub_messaging.py ./
COPY semgrep/worker.py ./worker.py
COPY semgrep/rules.yml /rules/securehub.yml
COPY semgrep/rules/gitlab/ /rules/gitlab/
COPY semgrep/rules/GITLAB-LICENSE.txt semgrep/rules/APACHE-2.0-LICENSE.txt /licenses/
ENTRYPOINT ["python3","/app/worker.py"]
