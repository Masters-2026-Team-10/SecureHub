#!/bin/sh
set -eu
base=http://platform:8000
email=owner@demo.local
password=${LOCAL_DEMO_PASSWORD:-SecureHubLocal2026!}
web=${WEB_BASE:-http://web}

# Frontend delivery: gzip-compressed, immutable hashed assets; revalidated app shell.
curl -fsS -D /tmp/web-index -o /tmp/web-index.html -H 'Accept-Encoding: gzip' "$web/"
grep -qi '^cache-control: no-cache' /tmp/web-index
asset=$(grep -o '/assets/index-[^"]*\.js' /tmp/web-index.html | head -n 1)
test -n "$asset"
curl -fsS -D /tmp/web-asset -o /dev/null -H 'Accept-Encoding: gzip' "$web$asset"
grep -qi '^content-encoding: gzip' /tmp/web-asset
grep -qi '^cache-control: public, max-age=31536000, immutable' /tmp/web-asset
curl -sS -o /dev/null -w '%{http_code}' "$web/assets/missing.js" | grep -q 404
curl -fsS -D /tmp/web-spa -o /dev/null "$web/projects"
grep -qi '^cache-control: no-cache' /tmp/web-spa
curl -fsS "$base/health" | grep -q '"status":"ok"'
auth_provider=$(curl -fsS "$base/api/v1/auth/config" | sed -n 's/.*"provider":"\([^"]*\)".*/\1/p')
if [ "$auth_provider" != database ]; then
  echo "Baseline acceptance: SKIP (AUTH_PROVIDER=$auth_provider; complete Cognito sign-in, MFA, and API checks in the browser)"
  exit 0
fi
curl -fsS -c /tmp/securehub-cookies -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"password\":\"$password\"}" "$base/api/v1/auth/login" > /tmp/login
user=$(sed -n 's/.*"token":"\([^"]*\)".*/\1/p' /tmp/login)
test -n "$user"
# Acquire CSRF token for cookie-authenticated requests
csrf_token=$(curl -fsS -b /tmp/securehub-cookies "$base/api/v1/auth/csrf-token" 2>/dev/null | sed -n 's/.*"csrfToken":"\([^"]*\)".*/\1/p')
curl -fsS -b /tmp/securehub-cookies "$base/api/v1/auth/me" | grep -q "$email"
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/auth/me" | grep -q "$email"
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects" | grep -q 'SecureHub Demo'
curl -fsS -H 'X-Demo-User: invalid-session' -H 'Content-Type: application/json' -d '{"target_type":"SAST","target":"demo/source"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/scans" -o /tmp/viewer -w '%{http_code}' | grep -q 401
curl -fsS -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"target_type":"DAST","target":"http://127.0.0.1"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/scans" -o /tmp/ssrf -w '%{http_code}' | grep -q 400
# AI uses the configured OpenAI-compatible endpoint. When it is reachable, exercise chat; otherwise the API must refuse with 503.
ai_status=$(curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai-status")
printf '%s' "$ai_status" | grep -q '"model":'
if printf '%s' "$ai_status" | grep -q '"available":true'; then
  ai_available=1
  chat=$(curl -fsS -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"question":"What should I prioritize?"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai/chat")
  conversation=$(printf '%s' "$chat" | sed -n 's/.*"conversationId":"\([^"]*\)".*/\1/p')
  test -n "$conversation"
  curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai/conversations/$conversation/messages" | grep -q '"role":"assistant"'
elif printf '%s' "$ai_status" | grep -q '"configured":false'; then
  ai_available=0
  curl -sS -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"question":"What should I prioritize?"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai/chat" -o /tmp/ai-chat-unavailable -w '%{http_code}' | grep -q 503
  grep -q 'AI unavailable' /tmp/ai-chat-unavailable
else
  # A model-list diagnostic cannot establish whether chat completions work.
  # Avoid a potentially billable hosted-model request in the acceptance suite.
  ai_available=unknown
fi
finding=$(curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
if [ -n "$finding" ]; then
  curl -fsS -X PATCH -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"review_state":"TO_FIX","assignee":"owner@demo.local"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding" | grep -q '"reviewState":"TO_FIX"'
  viewer=$(curl -fsS -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' -d "{\"email\":\"viewer@demo.local\",\"password\":\"$password\"}" "$base/api/v1/auth/login" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
  curl -sS -X PATCH -H "X-Demo-User: $viewer" -H 'Content-Type: application/json' -d '{"review_state":"ACCEPTED"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding" -o /tmp/finding-viewer -w '%{http_code}' | grep -q 403
  curl -fsS -X PATCH -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"review_state":"NEEDS_REVIEW"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding" | grep -q '"reviewState":"NEEDS_REVIEW"'
  if [ "$ai_available" = 1 ]; then
    analysis=$(curl -fsS -X POST -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding/analysis")
    printf '%s' "$analysis" | grep -q 'falsePositiveAssessment'
    analysis_id=$(printf '%s' "$analysis" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
    reused=$(curl -fsS -X POST -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding/analysis")
    reused_id=$(printf '%s' "$reused" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
    test -n "$analysis_id" && test "$analysis_id" = "$reused_id"
    curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/analyses?finding_id=$finding" | grep -q '"status":"COMPLETED"'
  elif [ "$ai_available" = 0 ]; then
    curl -sS -X POST -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/findings/$finding/analysis?force=true" -o /tmp/ai-analysis-unavailable -w '%{http_code}' | grep -q 503
    grep -q 'AI unavailable' /tmp/ai-analysis-unavailable
  fi
fi
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/members" | grep -q 'viewer@demo.local'
# Role matrix: Viewers read and chat but cannot run scans; Editors cannot manage members.
viewer=$(curl -fsS -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' -d "{\"email\":\"viewer@demo.local\",\"password\":\"$password\"}" "$base/api/v1/auth/login" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
editor=$(curl -fsS -H 'X-SecureHub-CLI: 1' -H 'Content-Type: application/json' -d "{\"email\":\"editor@demo.local\",\"password\":\"$password\"}" "$base/api/v1/auth/login" | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
test -n "$viewer" && test -n "$editor"
curl -fsS -H "X-Demo-User: $viewer" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/members" | grep -q 'editor@demo.local'
curl -sS -H "X-Demo-User: $viewer" -H 'Content-Type: application/json' -d '{"target_type":"SAST","target":"demo/source"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/scans" -o /tmp/scan-viewer -w '%{http_code}' | grep -q 403
viewer_chat=$(curl -sS -H "X-Demo-User: $viewer" -H 'Content-Type: application/json' -d '{"question":"What should I prioritize?"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai/chat" -o /tmp/chat-viewer -w '%{http_code}')
test "$viewer_chat" = 200 || test "$viewer_chat" = 503
curl -sS -H "X-Demo-User: $editor" -H 'Content-Type: application/json' -d '{"email":"someone@demo.local","role":"VIEWER"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/invitations" -o /tmp/invite-editor -w '%{http_code}' | grep -q 403
# Service health is platform-admin only; the demo owner is a platform admin in the local stack.
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/platform/service-health" | grep -q '"checkedAt"'
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/notifications" | grep -q 'Welcome to SecureHub'
telegram_status=$(curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/telegram")
if [ -n "${TELEGRAM_BOT_TOKEN:-}" ]; then
  printf '%s' "$telegram_status" | grep -q '"configured":true'
else
  printf '%s' "$telegram_status" | grep -q '"configured":false'
fi
curl -sS -H 'Content-Type: application/json' -d '{}' "$base/api/v1/telegram/webhook" -o /tmp/telegram-webhook -w '%{http_code}' | grep -q 403
curl -fsS -X POST -b /tmp/securehub-cookies -H "X-CSRF-Token: $csrf_token" -c /tmp/securehub-cookies "$base/api/v1/auth/logout" -o /tmp/logout
curl -sS -H "X-Demo-User: $user" "$base/api/v1/auth/me" -o /tmp/expired -w '%{http_code}' | grep -q 401
echo 'Baseline acceptance: PASS'
