#!/bin/sh
# Signed-in ZAP API scan of a deployed environment. ZAP sends the session cookie
# of a test account with every request and attacks each API operation of one
# project that account owns. Logout and password change are left out so the
# session survives the scan. The session token is removed from every report.
# Usage: SECUREHUB_SESSION=<cookie value> tests/prod-validation/zap-auth-scan.sh <host> <project-id> <out-dir>
# ZAP_DELAY_MS (default 600) paces the active scan to one thread with that delay
# between requests, so it stays under the API rate limit (120 per minute per
# session) instead of measuring the limiter. The environment does not publish its
# OpenAPI schema, so pass it as OPENAPI_FILE (for example from
# `kubectl port-forward deploy/platform-api 18000:8000` and /openapi.json).
set -eu
HOST=${1:?host}
PROJECT=${2:?project id}
OUT=${3:?output directory}
: "${SECUREHUB_SESSION:?set SECUREHUB_SESSION to the securehub_session cookie of the test account}"
zap=ghcr.io/zaproxy/zaproxy:2.17.1
delay=${ZAP_DELAY_MS:-600}
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
mkdir -p "$OUT"
: "${OPENAPI_FILE:?set OPENAPI_FILE to the API OpenAPI schema (JSON)}"
python3 "$here/../dast/prepare_openapi.py" "$OPENAPI_FILE" "$OUT/openapi-authscan.json" "$PROJECT"
docker run --rm -v "$OUT:/zap/wrk:rw" \
  -e ZAP_AUTH_HEADER=Cookie -e ZAP_AUTH_HEADER_VALUE="securehub_session=$SECUREHUB_SESSION" \
  -e ZAP_AUTH_HEADER_SITE="$HOST" -t "$zap" \
  zap-api-scan.py -t /zap/wrk/openapi-authscan.json -f openapi -O "https://$HOST" \
  -r preprod-api-auth-report.html -J preprod-api-auth-report.json -I \
  -z "-config scanner.threadPerHost=1 -config scanner.delayInMs=$delay" \
  > "$OUT/preprod-api-auth-console.txt" 2>&1 || rc=$?
echo "api-auth exit ${rc:-0}" >> "$OUT/preprod-api-auth-console.txt"
status=$(curl -s -o /dev/null -w '%{http_code}' -H "Cookie: securehub_session=$SECUREHUB_SESSION" "https://$HOST/api/v1/auth/me")
echo "session after scan: $status" >> "$OUT/preprod-api-auth-console.txt"
for file in "$OUT"/preprod-api-auth-*; do
  sed -i.bak "s|$SECUREHUB_SESSION|[REDACTED-SESSION]|g" "$file" && rm -f "$file.bak"
done
