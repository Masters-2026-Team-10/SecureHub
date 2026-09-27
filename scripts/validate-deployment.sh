#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
DOCKER=docker
if [ -x /Applications/Docker.app/Contents/Resources/bin/docker ]; then
  export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
  export DOCKER_CLI_PLUGIN_EXTRA_DIRS=/Applications/Docker.app/Contents/Resources/cli-plugins
fi
[ -f "$ROOT/.env.cloud" ] || cp "$ROOT/.env.cloud.example" "$ROOT/.env.cloud.validation"
ENV_FILE="$ROOT/.env.cloud"
[ -f "$ENV_FILE" ] || ENV_FILE="$ROOT/.env.cloud.validation"
SECUREHUB_ENV_FILE="$ENV_FILE" $DOCKER compose -f "$ROOT/infrastructure/digitalocean/compose.production.yml" --env-file "$ENV_FILE" config -q
terraform -chdir="$ROOT/infrastructure/digitalocean" fmt -check
echo "Hosted Compose and Terraform formatting validation: PASS"
rm -f "$ROOT/.env.cloud.validation"
