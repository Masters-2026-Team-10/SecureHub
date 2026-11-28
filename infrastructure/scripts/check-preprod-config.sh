#!/bin/sh
# Checks that the GitHub secrets and variables a preprod stage needs are set.
# The workflow maps each one into the environment under its own name. Only
# names are ever printed, never values.
#
# Usage: check-preprod-config.sh infra|deploy [--warn-only]
#   --warn-only  report problems as warnings and succeed; used while preprod is
#                switched off, before every deploy credential exists.
set -eu

stage=${1:-}
level=error
[ "${2:-}" = "--warn-only" ] && level=warning
case "$stage" in
  infra)
    required="PREPROD_DIGITALOCEAN_TOKEN PREPROD_TOFU_STATE_PASSPHRASE PREPROD_DO_REGION PREPROD_ACME_EMAIL"
    optional=""
    ;;
  deploy)
    required="PREPROD_KUBECONFIG_DEPLOYER PREPROD_GHCR_PULL_TOKEN PREPROD_GHCR_PULL_USERNAME
      PREPROD_SESSION_SECRET PREPROD_INTERNAL_TOKEN PREPROD_POSTGRES_PASSWORD
      PREPROD_RABBITMQ_PASSWORD PREPROD_KEDA_RABBITMQ_PASSWORD
      PREPROD_DUCKDNS_TOKEN PREPROD_DUCKDNS_SUBDOMAIN PREPROD_ACME_EMAIL
      PREPROD_GRAFANA_CLOUD_OTLP_TOKEN"
    optional="PREPROD_COGNITO_USER_POOL_ID PREPROD_COGNITO_USER_POOL_CLIENT_ID PREPROD_PLATFORM_ADMIN_EMAILS"
    ;;
  *)
    echo "usage: $0 infra|deploy [--warn-only]" >&2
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
  [ -n "$(value_of "$name")" ] || problem "$name is not set. Add it under Settings > Secrets and variables > Actions."
done

for name in $optional; do
  [ -n "$(value_of "$name")" ] || echo "::warning::$name is not set; the feature that uses it stays off."
done

# Format checks run only on values that are present; missing ones were reported above.
passphrase=$(value_of PREPROD_TOFU_STATE_PASSPHRASE)
if [ "$stage" = infra ] && [ -n "$passphrase" ] && [ "${#passphrase}" -lt 16 ]; then
  problem "PREPROD_TOFU_STATE_PASSPHRASE must be at least 16 characters."
fi

region=$(value_of PREPROD_DO_REGION)
if [ -n "$region" ] && ! printf '%s' "$region" | grep -Eq '^[a-z]{3}[0-9]$'; then
  problem "PREPROD_DO_REGION must be a region slug such as sgp1."
fi

email=$(value_of PREPROD_ACME_EMAIL)
if [ -n "$email" ] && ! printf '%s' "$email" | grep -q '@'; then
  problem "PREPROD_ACME_EMAIL must be an email address."
fi

if [ "$problems" -gt 0 ]; then
  echo "Preprod $stage configuration: $problems problem(s); nothing was changed." >&2
  [ "$level" = warning ] && exit 0
  exit 1
fi
echo "Preprod $stage configuration: PASS"
