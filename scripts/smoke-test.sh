#!/bin/sh
set -eu
base=${BASE_URL%/}
curl -fsS "$base/" | grep -q '<title>SecureHub</title>'
# The API proxy must answer JSON through the gateway, not fall back to the SPA shell.
body=$(curl -fsS "$base/api/v1/auth/config")
printf '%s' "$body" | grep -q '"provider"'
# Browser telemetry reaches the collector through the same-origin proxy; reads are refused.
code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
  -d '{"resourceSpans":[]}' "$base/otlp/v1/traces")
[ "$code" = 200 ] || { echo "OTLP ingest returned $code" >&2; exit 1; }
code=$(curl -sS -o /dev/null -w '%{http_code}' "$base/otlp/v1/traces")
[ "$code" = 403 ] || { echo "OTLP GET returned $code, expected 403" >&2; exit 1; }
echo "Smoke test: PASS"