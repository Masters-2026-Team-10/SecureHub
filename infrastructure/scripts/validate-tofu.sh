#!/bin/sh
# Static checks for the DOKS OpenTofu code: the shared stack and every
# environment's values file (infrastructure/digitalocean/doks/environments/<env>/
# values.tfvars). Needs no credentials and never touches DigitalOcean.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
DOKS="$ROOT/infrastructure/digitalocean/doks"
STACK="$DOKS/stack"

command -v tofu >/dev/null 2>&1 || { echo "tofu (OpenTofu >= 1.8) is required" >&2; exit 1; }

# State and plans belong on the tfstate branch only, never on a code branch.
tracked=$(git -C "$ROOT" ls-files -- 'infrastructure/digitalocean/doks/*.tfstate*' 'infrastructure/digitalocean/doks/*.tfplan')
if [ -n "$tracked" ]; then
  echo "State or plan files must not be committed here:" >&2
  printf '%s\n' "$tracked" >&2
  exit 1
fi

tofu -chdir="$DOKS" fmt -check -recursive
tofu -chdir="$STACK" init -backend=false -input=false -lockfile=readonly >/dev/null
tofu -chdir="$STACK" validate -no-color >/dev/null
rm -rf "$STACK/.terraform"
echo "valid: stack"

declared=$(sed -n 's/^variable "\([a-z0-9_]*\)".*/\1/p' "$STACK"/*.tf | sort -u)
# Set by the workflow or from GitHub secrets, never in a values file.
reserved="environment do_token state_passphrase"

problems=0
problem() { echo "$1" >&2; problems=$((problems + 1)); }

found=0
for dir in "$DOKS"/environments/*/; do
  environment=$(basename "$dir")
  found=$((found + 1))
  values="$dir/values.tfvars"
  [ -f "$values" ] || { problem "$environment: values.tfvars is missing"; continue; }

  extra=$(find "$dir" -mindepth 1 ! -name values.tfvars | sed "s|^$dir||")
  [ -z "$extra" ] || problem "$environment: only values.tfvars belongs in the environment folder, found: $extra"

  keys=$(sed -n 's/^[[:space:]]*\([a-z0-9_]*\)[[:space:]]*=.*/\1/p' "$values")
  while read -r key; do
    [ -n "$key" ] || continue
    case " $reserved " in
      *" $key "*) problem "$environment: $key must not be set in values.tfvars" ;;
    esac
    printf '%s\n' "$declared" | grep -qx "$key" || problem "$environment: $key is not a variable of the stack"
  done <<EOF_KEYS
$keys
EOF_KEYS
  echo "checked: $environment"
done
[ "$found" -gt 0 ] || problem "No environment under $DOKS/environments"

if [ "$problems" -gt 0 ]; then
  echo "OpenTofu validation: $problems problem(s)" >&2
  exit 1
fi
echo "OpenTofu validation: PASS (stack + $found environment(s))"
