#!/bin/sh
set -eu
base=http://platform:8000
user=owner@demo.local
curl -fsS "$base/health" | grep -q '"status":"ok"'
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects" | grep -q 'SecureHub Demo'
curl -fsS -H 'X-Demo-User: viewer@demo.local' -H 'Content-Type: application/json' -d '{"target_type":"SAST","target":"demo/source"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/scans" -o /tmp/viewer -w '%{http_code}' | grep -q 403
curl -fsS -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"target_type":"DAST","target":"http://127.0.0.1"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/scans" -o /tmp/ssrf -w '%{http_code}' | grep -q 400
curl -fsS -H "X-Demo-User: $user" -H 'Content-Type: application/json' -d '{"question":"What should I prioritize?"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/ai/chat" | grep -q 'Deterministic offline provider'
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/members" | grep -q 'viewer@demo.local'
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/integrations" | grep -q 'GitHub App'
curl -fsS -H "X-Demo-User: $user" "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/notifications" | grep -q 'Welcome to SecureHub'
curl -fsS -H 'X-Demo-User: viewer@demo.local' -H 'Content-Type: application/json' -d '{"email":"blocked@example.com","role":"VIEWER"}' "$base/api/v1/projects/00000000-0000-0000-0000-000000000001/invitations" -o /tmp/invite -w '%{http_code}' | grep -q 403
echo 'Baseline acceptance: PASS'
