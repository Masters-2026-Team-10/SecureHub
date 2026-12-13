#!/bin/sh
# Build SecureHub images locally on the Droplet and start the production stack.
#
# Runs from the repository root. Expects a populated `.env.cloud` at the
# repository root (used by the Compose defaults). Images are tagged under the
# `securehub-local` namespace so the Compose topology can reference them
# without a remote registry.
set -eu

cd "$(dirname "$0")/.."

export SECUREHUB_REGISTRY="${SECUREHUB_REGISTRY:-securehub-local}"
export IMAGE_VERSION="${IMAGE_VERSION:-latest}"

if [ -f "${SECUREHUB_ENV_FILE:-.env.cloud}" ]; then
  # shellcheck source=.env.cloud
  . "${SECUREHUB_ENV_FILE:-.env.cloud}"
fi

build() {
  name="$1"; context="$2"; dockerfile="$3"
  echo "==> build ${name}"
  docker build -t "${SECUREHUB_REGISTRY}/${name}:${IMAGE_VERSION}" -f "$dockerfile" "$context"
}

echo "==> build web"
docker build \
  --build-arg "COGNITO_USER_POOL_ID=${COGNITO_USER_POOL_ID:-}" \
  --build-arg "COGNITO_USER_POOL_CLIENT_ID=${COGNITO_USER_POOL_CLIENT_ID:-}" \
  --build-arg "VITE_OTEL_ENABLED=${VITE_OTEL_ENABLED:-false}" \
  --build-arg "VITE_OTEL_SAMPLE_RATE=${VITE_OTEL_SAMPLE_RATE:-1}" \
  -t "${SECUREHUB_REGISTRY}/web:${IMAGE_VERSION}" -f frontend/web/Dockerfile frontend/web
build platform . backend/Dockerfile
build semgrep-worker services/scanners services/scanners/semgrep/Dockerfile
build zap-worker services/scanners services/scanners/zap/Dockerfile
build egress-proxy services/scanners services/scanners/egress-proxy/Dockerfile

echo "==> start stack"
docker compose \
  --env-file "${SECUREHUB_ENV_FILE:-.env.cloud}" \
  -f infrastructure/compose.yml \
  -f infrastructure/digitalocean/compose.production.yml \
  up -d --remove-orphans
