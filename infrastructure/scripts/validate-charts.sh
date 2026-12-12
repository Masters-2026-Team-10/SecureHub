#!/bin/sh
# Lints and renders every chart with every environment's values
# (infrastructure/kubernetes/environments/<env>/). Needs Helm and network
# access for the pinned upstream charts; no cluster or secrets.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
CHARTS="$ROOT/infrastructure/kubernetes/charts"
ENVIRONMENTS="$ROOT/infrastructure/kubernetes/environments"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT" "$CHARTS/keda/charts" "$CHARTS/traefik/charts"' EXIT

command -v helm >/dev/null 2>&1 || { echo "helm is required" >&2; exit 1; }

# Helm resolves the pinned upstream charts in Chart.lock through these repositories.
helm repo add kedacore https://kedacore.github.io/charts --force-update >/dev/null
helm repo add traefik https://traefik.github.io/charts --force-update >/dev/null
helm dependency build "$CHARTS/keda" >/dev/null
helm dependency build "$CHARTS/traefik" >/dev/null

# Placeholder tags and host: only the rendering is checked here.
APP_SETTINGS="--set-string host=validate.example.invalid \
  --set-string images.platform.tag=validate --set-string images.web.tag=validate \
  --set-string images.semgrepWorker.tag=validate --set-string images.zapWorker.tag=validate \
  --set-string images.egressProxy.tag=validate"

found=0
for dir in "$ENVIRONMENTS"/*/; do
  environment=$(basename "$dir")
  mkdir -p "$OUT/$environment"
  for chart in cluster-bootstrap keda traefik securehub-data securehub; do
    set -- -f "$dir/values-$chart.yaml"
    if [ "$chart" = traefik ]; then
      set -- "$@" --set-string traefik.certificatesResolvers.letsencrypt.acme.email=ops@example.invalid
    fi
    if [ "$chart" = securehub ]; then
      # shellcheck disable=SC2086 # APP_SETTINGS is a list of flags
      set -- "$@" $APP_SETTINGS
    fi
    helm lint --quiet "$CHARTS/$chart" "$@" >/dev/null
    helm template "$chart" "$CHARTS/$chart" --namespace securehub "$@" > "$OUT/$environment/$chart.yaml"
    echo "$environment: rendered $chart ($(grep -c '^kind:' "$OUT/$environment/$chart.yaml") objects)"
  done
  found=$((found + 1))
done
[ "$found" -gt 0 ] || { echo "No environment under $ENVIRONMENTS" >&2; exit 1; }

# Optional schema check when kubeconform is installed.
if command -v kubeconform >/dev/null 2>&1; then
  kubeconform -strict -summary -ignore-missing-schemas -kubernetes-version 1.33.0 "$OUT"/*/*.yaml
fi
echo "Chart validation: PASS ($found environment(s))"
