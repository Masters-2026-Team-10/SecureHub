#!/bin/sh
# Lints and renders every preprod chart with the preprod values. Needs Helm
# and network access for the pinned upstream charts; no cluster or secrets.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
CHARTS="$ROOT/infrastructure/kubernetes/charts"
VALUES="$ROOT/infrastructure/kubernetes/environments/preprod"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT

command -v helm >/dev/null 2>&1 || { echo "helm is required" >&2; exit 1; }

# Helm resolves the pinned upstream charts in Chart.lock through these repositories.
helm repo add kedacore https://kedacore.github.io/charts --force-update >/dev/null
helm repo add traefik https://traefik.github.io/charts --force-update >/dev/null

# Placeholder tags and host: only the rendering is checked here.
APP_SETTINGS="--set-string host=preprod.example.invalid \
  --set-string images.platform.tag=validate --set-string images.web.tag=validate \
  --set-string images.semgrepWorker.tag=validate --set-string images.zapWorker.tag=validate"

for chart in cluster-bootstrap keda traefik securehub-data securehub; do
  values="$VALUES/values-$chart.yaml"
  set -- -f "$values"
  case "$chart" in
    keda|traefik) helm dependency build "$CHARTS/$chart" >/dev/null ;;
  esac
  if [ "$chart" = traefik ]; then
    set -- "$@" --set-string traefik.certificatesResolvers.letsencrypt.acme.email=ops@example.invalid
  fi
  if [ "$chart" = securehub ]; then
    # shellcheck disable=SC2086 # APP_SETTINGS is a list of flags
    set -- "$@" $APP_SETTINGS
  fi
  helm lint --quiet "$CHARTS/$chart" "$@"
  helm template "$chart" "$CHARTS/$chart" --namespace securehub "$@" > "$OUT/$chart.yaml"
  echo "rendered $chart: $(grep -c '^kind:' "$OUT/$chart.yaml") objects"
done

# Optional schema check when kubeconform is installed (CI installs it).
if command -v kubeconform >/dev/null 2>&1; then
  kubeconform -strict -summary -ignore-missing-schemas -kubernetes-version 1.33.0 "$OUT"/*.yaml
fi
echo "Preprod chart validation: PASS"
