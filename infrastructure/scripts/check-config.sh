#!/bin/sh
# Checks that the GitHub secrets and variables an environment stage needs are
# set. GitHub names carry the environment prefix (PREPROD_DIGITALOCEAN_TOKEN);
# the workflow passes each value under its neutral name (DIGITALOCEAN_TOKEN).
# Only names are ever printed, never values.
#
# Usage: check-config.sh <environment> infra|deploy [--warn-only]
#   --warn-only  report problems as warnings and succeed; used while the
#                environment is switched off, before every credential exists.
set -eu

environment=${1:-}
stage=${2:-}
level=error
[ "${3:-}" = "--warn-only" ] && level=warning

case "$environment" in
  ''|*[!a-z0-9-]*) echo "usage: $0 <environment> infra|deploy [--warn-only]" >&2; exit 2 ;;
esac
prefix=$(printf '%s' "$environment" | tr 'a-z-' 'A-Z_')

case "$stage" in
  infra)
    required="DIGITALOCEAN_TOKEN TOFU_STATE_PASSPHRASE DO_REGION ACME_EMAIL"
    optional=""
    ;;
  deploy)
    required="KUBECONFIG_DEPLOYER GHCR_PULL_TOKEN GHCR_PULL_USERNAME
      SESSION_SECRET INTERNAL_TOKEN POSTGRES_PASSWORD
      RABBITMQ_PASSWORD KEDA_RABBITMQ_PASSWORD
      DUCKDNS_TOKEN DUCKDNS_SUBDOMAIN ACME_EMAIL
      GRAFANA_CLOUD_OTLP_TOKEN"
    optional="COGNITO_USER_POOL_ID COGNITO_USER_POOL_CLIENT_ID PLATFORM_ADMIN_EMAILS"
    ;;
  *)
    echo "usage: $0 <environment> infra|deploy [--warn-only]" >&2
    exit 2
    ;;
esac

value_of() {
  printenv "$1" 2>/dev/null || true
}

problems=0
problem() {
  echo "::$level::$1"
  problems=$((problems + 1))
}

for name in $required; do
  [ -n "$(value_of "$name")" ] || problem "${prefix}_$name is not set. Add it under Settings > Secrets and variables > Actions."
done

for name in $optional; do
  [ -n "$(value_of "$name")" ] || echo "::warning::${prefix}_$name is not set; the feature that uses it stays off."
done

# Format checks run only on values that are present; missing ones were reported above.
passphrase=$(value_of TOFU_STATE_PASSPHRASE)
if [ "$stage" = infra ] && [ -n "$passphrase" ] && [ "${#passphrase}" -lt 16 ]; then
  problem "${prefix}_TOFU_STATE_PASSPHRASE must be at least 16 characters."
fi

region=$(value_of DO_REGION)
if [ -n "$region" ] && ! printf '%s' "$region" | grep -Eq '^[a-z]{3}[0-9]$'; then
  problem "${prefix}_DO_REGION must be a region slug such as sgp1."
fi

email=$(value_of ACME_EMAIL)
if [ -n "$email" ] && ! printf '%s' "$email" | grep -q '@'; then
  problem "${prefix}_ACME_EMAIL must be an email address."
fi

if [ "$problems" -gt 0 ]; then
  echo "$environment $stage configuration: $problems problem(s); nothing was changed." >&2
  [ "$level" = warning ] && exit 0
  exit 1
fi
echo "$environment $stage configuration: PASS"
