#!/bin/sh
set -eu

required_files='AGENTS.md
CONTRIBUTING.md
frontend/web/AGENTS.md
.github/pull_request_template.md
skills/securehub-engineering-standards/SKILL.md
skills/securehub-engineering-standards/agents/openai.yaml
skills/securehub-engineering-standards/references/object-oriented-design.md
skills/securehub-engineering-standards/references/python-backend.md
skills/securehub-engineering-standards/references/typescript-react.md
skills/securehub-engineering-standards/references/services-security-testing.md
skills/securehub-engineering-standards/references/pull-request-handoff.md'

printf '%s\n' "$required_files" | while IFS= read -r path; do
  [ -s "$path" ] || { echo "Missing required engineering-standards file: $path" >&2; exit 1; }
done

grep -q '^name: securehub-engineering-standards$' skills/securehub-engineering-standards/SKILL.md
grep -q '^description: ' skills/securehub-engineering-standards/SKILL.md
grep -q 'pull-request-handoff.md' skills/securehub-engineering-standards/SKILL.md
grep -q 'pull-request-handoff.md' AGENTS.md
grep -q 'pull-request-handoff.md' CONTRIBUTING.md
grep -q 'typescript-react.md' frontend/web/AGENTS.md
grep -q 'format:check' .github/workflows/02-frontend-build.yml
if grep -R -n -E '\[TODO|TODO:' skills/securehub-engineering-standards CONTRIBUTING.md AGENTS.md; then
  echo 'Unresolved TODO found in engineering standards' >&2
  exit 1
fi

echo 'SecureHub engineering standards are present and complete.'
