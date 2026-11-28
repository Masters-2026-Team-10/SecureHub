#!/bin/sh
# Static checks for the preprod infrastructure. Needs no credentials and never
# touches DigitalOcean, so it is safe to run locally and on pull requests.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
MODULE="$ROOT/infrastructure/digitalocean/doks"

command -v tofu >/dev/null 2>&1 || { echo "tofu (OpenTofu >= 1.8) is required" >&2; exit 1; }

# State and plans belong on the tfstate branch only, never on a code branch.
tracked=$(git -C "$ROOT" ls-files -- 'infrastructure/digitalocean/doks/*.tfstate*' 'infrastructure/digitalocean/doks/*.tfplan')
if [ -n "$tracked" ]; then
  echo "State or plan files must not be committed here:" >&2
  printf '%s\n' "$tracked" >&2
  exit 1
fi

tofu -chdir="$MODULE" fmt -check -recursive
tofu -chdir="$MODULE" init -backend=false -input=false -lockfile=readonly >/dev/null
tofu -chdir="$MODULE" validate -no-color

echo "Preprod OpenTofu validation: PASS"
