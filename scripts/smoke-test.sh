#!/bin/sh
set -eu
base=${BASE_URL%/}
curl -fsS "$base/" | grep -q '<title>SecureHub</title>'
# The API proxy must answer JSON through the gateway, not fall back to the SPA shell.
body=$(curl -fsS "$base/api/v1/auth/config")
printf '%s' "$body" | grep -q '"provider"'
echo "Smoke test: PASS"