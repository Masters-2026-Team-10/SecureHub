#!/bin/sh
# DAST of SecureHub, scan 1: OWASP ZAP baseline (passive) scan of the web app as an anonymous visitor.
# Target: the isolated stack built from master, started as its own Compose project:
#   docker compose -p sh-dast -f infrastructure/compose.yml -f infrastructure/local/compose.yml \
#     -f compose-dast-override.yml --env-file .env up -d --build
# Usage: ./run-baseline-scan.sh <output-dir>
set -u
OUT=$1
docker run --rm --network sh-dast_control -v "$OUT":/zap/wrk:rw -t ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t http://web/ -m 3 -r baseline-report.html -J baseline-report.json -I > "$OUT/baseline-console.txt" 2>&1
echo "baseline exit $?" >> "$OUT/baseline-console.txt"
