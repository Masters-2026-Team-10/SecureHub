#!/bin/sh
# Renders the application charts (securehub, securehub-data) with every
# environment's values into <out-dir>/<env>/, so the Trivy IaC scan in CI Stage 4
# checks the manifests that are actually deployed. Trivy renders a chart itself
# only with its default values, and these charts need an environment's values.
# Placeholder host and image tags: only the manifests matter here. Needs Helm.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
CHARTS="$ROOT/infrastructure/kubernetes/charts"
OUT=${1:?output directory}
for dir in "$ROOT"/infrastructure/kubernetes/environments/*/; do
  environment=$(basename "$dir")
  mkdir -p "$OUT/$environment"
  helm template securehub-data "$CHARTS/securehub-data" --namespace securehub \
    -f "$dir/values-securehub-data.yaml" > "$OUT/$environment/securehub-data.yaml"
  helm template securehub "$CHARTS/securehub" --namespace securehub \
    -f "$dir/values-securehub.yaml" --set-string host=scan.example.invalid \
    --set-string images.platform.tag=scan --set-string images.web.tag=scan \
    --set-string images.semgrepWorker.tag=scan --set-string images.zapWorker.tag=scan \
    --set-string images.egressProxy.tag=scan > "$OUT/$environment/securehub.yaml"
  echo "$environment: rendered securehub-data and securehub for the IaC scan"
done
