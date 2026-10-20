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
  --build-arg "VITE_COGNITO_USER_POOL_ID=${VITE_COGNITO_USER_POOL_ID:-}" \
  --build-arg "VITE_COGNITO_USER_POOL_CLIENT_ID=${VITE_COGNITO_USER_POOL_CLIENT_ID:-}" \
  -t "${SECUREHUB_REGISTRY}/web:${IMAGE_VERSION}" -f frontend/web/Dockerfile frontend/web
build api-gateway backend backend/services/api-gateway/Dockerfile
build authentication backend backend/services/authentication/Dockerfile
build projects backend backend/services/projects/Dockerfile
build scans backend backend/services/scans/Dockerfile
build findings backend backend/services/findings/Dockerfile
build ai-analysis backend backend/services/ai-analysis/Dockerfile
build notifications backend backend/services/notifications/Dockerfile
build telegram backend backend/services/telegram/Dockerfile
build semgrep-worker services/scanners services/scanners/semgrep/Dockerfile
build zap-worker services/scanners services/scanners/zap/Dockerfile

echo "==> start stack"
docker compose \
  --env-file "${SECUREHUB_ENV_FILE:-.env.cloud}" \
  -f infrastructure/digitalocean/compose.production.yml \
  up -d --remove-orphans
