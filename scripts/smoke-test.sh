#!/bin/sh
# SecureHub hosted smoke test.
#
# Fast, shallow post-deployment verification that the hosted environment is
# alive and serving the critical path. This is intentionally NOT the full
# acceptance suite (tests/acceptance/run.sh); it only proves that a deploy did
# not break the app badly enough to require an immediate rollback.
#
# Usage:
#   BASE_URL=https://securehub.example.com ./scripts/smoke-test.sh
#
# Environment:
#   BASE_URL   Hosted HTTPS origin (required). No trailing slash.
#   TIMEOUT    Per-request timeout in seconds (default 15).
#   RETRIES    Readiness retry attempts (default 30).
#   SLEEP      Seconds between readiness retries (default 5).
set -eu

BASE_URL=${BASE_URL:-}
TIMEOUT=${TIMEOUT:-15}
RETRIES=${RETRIES:-30}
SLEEP=${SLEEP:-5}

if [ -z "$BASE_URL" ]; then
  echo "BASE_URL is required, for example BASE_URL=https://securehub.example.com" >&2
  exit 2
fi

BASE_URL=${BASE_URL%/}
fail() {
  echo "SMOKE FAIL: $1" >&2
  exit 1
}

echo "SecureHub smoke test against $BASE_URL"

# 1. Wait for the gateway aggregate readiness endpoint to report healthy.
attempt=1
ready=0
while [ "$attempt" -le "$RETRIES" ]; do
  if curl -fsS --max-time "$TIMEOUT" "$BASE_URL/api/v1/auth/config" >/tmp/securehub-smoke-config 2>/dev/null; then
    ready=1
    break
  fi
  echo "  waiting for readiness ($attempt/$RETRIES)..."
  attempt=$((attempt + 1))
  sleep "$SLEEP"
done
[ "$ready" -eq 1 ] || fail "auth config endpoint did not become ready at $BASE_URL/api/v1/auth/config"

# 2. Authentication configuration is served through Nginx -> gateway -> authentication.
grep -q '"provider"' /tmp/securehub-smoke-config || fail "auth config response missing provider field"
echo "  ok: auth config reachable"

# 3. The SPA shell is served by the web container.
curl -fsS --max-time "$TIMEOUT" "$BASE_URL/" -o /tmp/securehub-smoke-index || fail "frontend root did not return 200"
grep -qi '<div id="root"' /tmp/securehub-smoke-index || fail "frontend root did not contain the app mount point"
echo "  ok: frontend shell served"

# 4. TLS is valid and HTTP redirects to HTTPS (Caddy + DNS).
if printf '%s' "$BASE_URL" | grep -q '^https://'; then
  http_url=$(printf '%s' "$BASE_URL" | sed 's/^https:/http:/')
  redirect_code=$(curl -sS --max-time "$TIMEOUT" -o /dev/null -w '%{http_code}' "$http_url/" || true)
  case "$redirect_code" in
    301|302|307|308) echo "  ok: HTTP redirects to HTTPS ($redirect_code)" ;;
    *) fail "expected HTTP->HTTPS redirect, got '$redirect_code'" ;;
  esac
fi

# 5. A login attempt reaches the database and returns the expected auth response.
login_code=$(curl -sS --max-time "$TIMEOUT" -o /tmp/securehub-smoke-login -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  -d '{"email":"smoke-test@invalid.local","password":"not-a-real-password"}' \
  "$BASE_URL/api/v1/auth/login" || true)
case "$login_code" in
  200|400|401|403) echo "  ok: login endpoint reachable ($login_code)" ;;
  *) fail "login endpoint returned unexpected status '$login_code'" ;;
esac

echo "Hosted smoke test: PASS"
