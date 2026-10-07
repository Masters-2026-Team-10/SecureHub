FROM semgrep/semgrep:1.88.0
COPY worker.py /worker.py
COPY rules.yml /rules/rules.yml
ENTRYPOINT ["python3","/worker.py"]
