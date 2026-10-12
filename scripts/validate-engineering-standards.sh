#!/bin/sh
set -eu

required_files='AGENTS.md
CONTRIBUTING.md
frontend/web/AGENTS.md
.github/pull_request_template.md
.apm/skills/securehub-engineering-standards/SKILL.md
.apm/skills/securehub-engineering-standards/agents/openai.yaml
.apm/skills/securehub-engineering-standards/references/object-oriented-design.md
.apm/skills/securehub-engineering-standards/references/python-backend.md
.apm/skills/securehub-engineering-standards/references/typescript-react.md
.apm/skills/securehub-engineering-standards/references/services-security-testing.md
.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md'

printf '%s\n' "$required_files" | while IFS= read -r path; do
  [ -s "$path" ] || { echo "Missing required engineering-standards file: $path" >&2; exit 1; }
done

grep -q '^name: securehub-engineering-standards$' .apm/skills/securehub-engineering-standards/SKILL.md
grep -q '^description: ' .apm/skills/securehub-engineering-standards/SKILL.md
grep -q 'pull-request-handoff.md' .apm/skills/securehub-engineering-standards/SKILL.md
grep -q 'pull-request-handoff.md' AGENTS.md
grep -q 'pull-request-handoff.md' CONTRIBUTING.md
grep -q 'typescript-react.md' frontend/web/AGENTS.md
grep -q 'format:check' .github/workflows/02-frontend-build.yml
if grep -R -n -E '\[TODO|TODO:' .apm/skills/securehub-engineering-standards CONTRIBUTING.md AGENTS.md; then
  echo 'Unresolved TODO found in engineering standards' >&2
  exit 1
fi

./scripts/validate-skills.sh

echo 'SecureHub engineering standards are present and complete.'
