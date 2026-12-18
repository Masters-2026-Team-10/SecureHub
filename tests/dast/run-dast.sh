#!/bin/sh
# DAST of SecureHub with OWASP ZAP against an isolated local stack built from this checkout.
#   1. baseline: passive scan of the web app as an anonymous visitor
#   2. api: active scan of every operation in the OpenAPI schema, signed in as the demo Owner
# Start the stack first (no host ports, so it runs beside the developer stack):
#   docker compose -p sh-dast -f infrastructure/compose.yml -f infrastructure/local/compose.yml \
#     -f tests/dast/compose-dast.yml --env-file .env up -d --build
# Set API_RATE_LIMIT_REQUESTS high in that .env so the scan measures the app, not the limiter.
# Usage: LOCAL_DEMO_PASSWORD=... tests/dast/run-dast.sh <output-dir>
set -eu
out=$(cd "$1" && pwd)
network=${DAST_NETWORK:-sh-dast_control}
zap=ghcr.io/zaproxy/zaproxy:stable
curl_image=curlimages/curl:8.10.1
here=$(cd "$(dirname "$0")" && pwd)

docker run --rm --network "$network" -v "$out":/zap/wrk:rw -t "$zap" \
  zap-baseline.py -t http://web/ -m 3 -r baseline-report.html -J baseline-report.json -I \
  > "$out/baseline-console.txt" 2>&1 || rc=$?
echo "baseline exit ${rc:-0}" >> "$out/baseline-console.txt"

docker run --rm --network "$network" "$curl_image" -fsS http://platform:8000/openapi.json > "$out/openapi.json"
python3 "$here/prepare_openapi.py" "$out/openapi.json" "$out/openapi-authscan.json"
rm "$out/openapi.json"

token=$(docker run --rm --network "$network" "$curl_image" -fsS -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' \
  -d "{\"email\":\"owner@demo.local\",\"password\":\"$LOCAL_DEMO_PASSWORD\"}" http://web/api/v1/auth/login \
  | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
[ -n "$token" ] || { echo "login failed" >&2; exit 1; }

# ZAP adds the session header to every request it sends to the web host.
docker run --rm --network "$network" -v "$out":/zap/wrk:rw \
  -e ZAP_AUTH_HEADER=X-Demo-User -e ZAP_AUTH_HEADER_VALUE="$token" -e ZAP_AUTH_HEADER_SITE=web -t "$zap" \
  zap-api-scan.py -t /zap/wrk/openapi-authscan.json -f openapi -O http://web \
  -r api-auth-report.html -J api-auth-report.json -I > "$out/api-auth-console.txt" 2>&1 || api_rc=$?
echo "api-auth exit ${api_rc:-0}" >> "$out/api-auth-console.txt"
status=$(docker run --rm --network "$network" "$curl_image" -sS -o /dev/null -w '%{http_code}' \
  -H "X-Demo-User: $token" http://web/api/v1/auth/me)
echo "session after scan: $status" >> "$out/api-auth-console.txt"

# Never keep the session token in the reports.
for file in "$out"/baseline-* "$out"/api-auth-*; do
  sed -i.bak "s/$token/[REDACTED-SESSION]/g" "$file" && rm -f "$file.bak"
done
