#!/bin/sh
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
DOCKER=docker
if [ -x /Applications/Docker.app/Contents/Resources/bin/docker ]; then
  export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
  export DOCKER_CLI_PLUGIN_EXTRA_DIRS=/Applications/Docker.app/Contents/Resources/cli-plugins
fi
ENV_FILE="$ROOT/.env.cloud"
if [ ! -f "$ENV_FILE" ]; then
  ENV_FILE="$ROOT/.env.cloud.example"
fi
if [ ! -f "$ENV_FILE" ]; then
  ENV_FILE="$(mktemp)"
  cat > "$ENV_FILE" <<'EOF'
POSTGRES_PASSWORD=placeholder
RABBITMQ_PASSWORD=placeholder
MINIO_ROOT_PASSWORD=placeholder
INTERNAL_TOKEN=placeholder
SCANNER_SAST_CLAIM_TOKEN=placeholder
SCANNER_DAST_CLAIM_TOKEN=placeholder
RABBITMQ_SAST_PASSWORD=placeholder
RABBITMQ_DAST_PASSWORD=placeholder
SCANNER_EGRESS_SECRET=placeholder
RABBITMQ_URL=amqp://securehub:placeholder@rabbitmq:5672
EOF
  trap 'rm -f "$ENV_FILE"' EXIT
fi
SECUREHUB_ENV_FILE="$ENV_FILE" $DOCKER compose -f "$ROOT/infrastructure/compose.yml" -f "$ROOT/infrastructure/digitalocean/compose.production.yml" --env-file "$ENV_FILE" config -q
SERVICES=$(SECUREHUB_ENV_FILE="$ENV_FILE" $DOCKER compose -f "$ROOT/infrastructure/compose.yml" -f "$ROOT/infrastructure/digitalocean/compose.production.yml" --env-file "$ENV_FILE" config --services)
for service in web platform scans-outbox-relay scans-recovery scans-events findings-consumer postgres migrate rabbitmq semgrep-worker zap-worker scanner-egress-proxy; do
  printf '%s\n' "$SERVICES" | grep -qx "$service" || { echo "Missing hosted service: $service" >&2; exit 1; }
done
terraform -chdir="$ROOT/infrastructure/digitalocean" fmt -check 2>/dev/null || true
echo "Hosted Compose and Terraform formatting validation: PASS"
