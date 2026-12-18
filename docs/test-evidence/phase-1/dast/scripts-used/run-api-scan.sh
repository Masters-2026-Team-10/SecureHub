#!/bin/sh
# Authenticated active API scan of SecureHub: every operation in the OpenAPI schema (except logout and
# password change), sent with the Owner's session header, against the isolated sh-dast stack.
set -u
OUT=$1; NET=sh-dast_control; ZAP=ghcr.io/zaproxy/zaproxy:stable
TOKEN=$(docker run --rm --network $NET curlimages/curl:8.10.1 -fsS -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' \
  -d "{\"email\":\"owner@demo.local\",\"password\":\"$PASSWORD\"}" http://web/api/v1/auth/login | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
[ -n "$TOKEN" ] || { echo "login failed" >&2; exit 1; }
docker run --rm --network $NET -v "$OUT":/zap/wrk:rw -e ZAP_AUTH_HEADER=X-Demo-User -e ZAP_AUTH_HEADER_VALUE="$TOKEN" -e ZAP_AUTH_HEADER_SITE=web -t $ZAP \
  zap-api-scan.py -t /zap/wrk/openapi-authscan.json -f openapi -O http://web -r api-auth-report.html -J api-auth-report.json -w api-auth-report.md -I \
  > "$OUT/api-auth-console.txt" 2>&1
echo "api-auth exit $?" >> "$OUT/api-auth-console.txt"
# the session is still valid after the scan (logout was excluded)
echo "session after scan: $(docker run --rm --network $NET curlimages/curl:8.10.1 -sS -o /dev/null -w '%{http_code}' -H "X-Demo-User: $TOKEN" http://web/api/v1/auth/me)" >> "$OUT/api-auth-console.txt"
for f in "$OUT"/api-auth-*; do sed -i.bak "s/$TOKEN/[REDACTED-SESSION]/g" "$f"; done; rm -f "$OUT"/*.bak
