FROM semgrep/semgrep:1.88.0
COPY worker.py /worker.py
COPY rules.yml /rules/securehub.yml
COPY rules/gitlab/ /rules/gitlab/
COPY rules/GITLAB-LICENSE.txt rules/APACHE-2.0-LICENSE.txt /licenses/
ENTRYPOINT ["python3","/worker.py"]
