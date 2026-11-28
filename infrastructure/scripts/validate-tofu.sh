#!/bin/sh
# Static checks for the DOKS OpenTofu code: the shared module and every
# environment root under infrastructure/digitalocean/doks/environments/. Needs
# no credentials and never touches DigitalOcean.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
DOKS="$ROOT/infrastructure/digitalocean/doks"

command -v tofu >/dev/null 2>&1 || { echo "tofu (OpenTofu >= 1.8) is required" >&2; exit 1; }

# State and plans belong on the tfstate branch only, never on a code branch.
tracked=$(git -C "$ROOT" ls-files -- 'infrastructure/digitalocean/doks/*.tfstate*' 'infrastructure/digitalocean/doks/*.tfplan')
if [ -n "$tracked" ]; then
  echo "State or plan files must not be committed here:" >&2
  printf '%s\n' "$tracked" >&2
  exit 1
fi

tofu -chdir="$DOKS" fmt -check -recursive

found=0
for dir in "$DOKS"/environments/*/; do
  environment=$(basename "$dir")
  tofu -chdir="$dir" init -backend=false -input=false -lockfile=readonly >/dev/null
  tofu -chdir="$dir" validate -no-color >/dev/null
  rm -rf "$dir/.terraform"
  echo "valid: $environment"
  found=$((found + 1))
done
[ "$found" -gt 0 ] || { echo "No environment under $DOKS/environments" >&2; exit 1; }

echo "OpenTofu validation: PASS ($found environment(s))"
