#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
DOCKER=docker
if [ -x /Applications/Docker.app/Contents/Resources/bin/docker ]; then
  export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
  export DOCKER_CLI_PLUGIN_EXTRA_DIRS=/Applications/Docker.app/Contents/Resources/cli-plugins
fi
ENV_FILE="$ROOT/.env.cloud.example"
SECUREHUB_ENV_FILE="$ENV_FILE" $DOCKER compose -f "$ROOT/infrastructure/digitalocean/compose.production.yml" --env-file "$ENV_FILE" config -q
SERVICES=$(SECUREHUB_ENV_FILE="$ENV_FILE" $DOCKER compose -f "$ROOT/infrastructure/digitalocean/compose.production.yml" --env-file "$ENV_FILE" config --services)
for service in web api-gateway authentication projects scans scans-outbox-relay scans-recovery scans-events findings findings-consumer ai-analysis notifications telegram postgres migrate rabbitmq semgrep-worker zap-worker; do
  printf '%s\n' "$SERVICES" | grep -qx "$service" || { echo "Missing hosted service: $service" >&2; exit 1; }
done
terraform -chdir="$ROOT/infrastructure/digitalocean" fmt -check
echo "Hosted Compose and Terraform formatting validation: PASS"
