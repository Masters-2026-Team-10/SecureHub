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
    # The region and sizes live in infrastructure/digitalocean/doks/environments/<env>/values.tfvars.
    required="DIGITALOCEAN_TOKEN TOFU_STATE_PASSPHRASE ACME_EMAIL"
    optional=""
    ;;
  deploy)
    required="DIGITALOCEAN_TOKEN GHCR_PULL_TOKEN GHCR_PULL_USERNAME
      SESSION_SECRET INTERNAL_TOKEN SCANNER_SAST_CLAIM_TOKEN SCANNER_DAST_CLAIM_TOKEN SCANNER_EGRESS_SECRET POSTGRES_PASSWORD
      RABBITMQ_PASSWORD RABBITMQ_SAST_PASSWORD RABBITMQ_DAST_PASSWORD KEDA_RABBITMQ_PASSWORD
      DUCKDNS_TOKEN DUCKDNS_SUBDOMAIN ACME_EMAIL
      GRAFANA_CLOUD_OTLP_TOKEN"
    optional="COGNITO_USER_POOL_ID COGNITO_USER_POOL_CLIENT_ID PLATFORM_ADMIN_EMAILS"
    # An environment whose values switch the in-cluster PostgreSQL off uses an
    # external database and must name it.
    data_values="$(dirname "$0")/../kubernetes/environments/$environment/values-securehub-data.yaml"
    if [ -f "$data_values" ] && awk '/^postgres:/{p=1; next} /^[^ #]/{p=0} p && /^  enabled: *false/{found=1} END{exit !found}' "$data_values"; then
      required="$required DATABASE_URL"
    fi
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

database_url=$(value_of DATABASE_URL)
if [ "$stage" = deploy ] && [ -n "$database_url" ]; then
  case "$database_url" in
    postgresql://*|postgres://*) ;;
    *) problem "${prefix}_DATABASE_URL must be a postgresql:// URL." ;;
  esac
  # Port 6543 is Supabase's transaction pooler, which cannot run migrations;
  # the session pooler on port 5432 must be used instead (see
  # docs/design-docs/preprod-one-time-setup.md).
  hostport=${database_url##*@}
  hostport=${hostport%%[/?#]*}
  case "$hostport" in
    *:*)
      if [ "${hostport##*:}" = "6543" ]; then
        problem "${prefix}_DATABASE_URL must use the session pooler (port 5432), not the transaction pooler (port 6543)."
      fi
      ;;
  esac
  case "$database_url" in
    *sslmode=*) ;;
    *) echo "::warning::${prefix}_DATABASE_URL has no sslmode= parameter; the session pooler expects sslmode=require." ;;
  esac
fi

email=$(value_of ACME_EMAIL)
if [ -n "$email" ] && ! printf '%s' "$email" | grep -q '@'; then
  problem "${prefix}_ACME_EMAIL must be an email address."
fi

for key in SCANNER_SAST_CLAIM_TOKEN SCANNER_DAST_CLAIM_TOKEN SCANNER_EGRESS_SECRET RABBITMQ_SAST_PASSWORD RABBITMQ_DAST_PASSWORD; do
  secret=$(value_of "$key")
  if [ "$stage" = deploy ] && [ -n "$secret" ] && [ "${#secret}" -lt 32 ]; then
    problem "${prefix}_${key} must be at least 32 characters."
  fi
done

if [ "$problems" -gt 0 ]; then
  echo "$environment $stage configuration: $problems problem(s); nothing was changed." >&2
  [ "$level" = warning ] && exit 0
  exit 1
fi
echo "$environment $stage configuration: PASS"
