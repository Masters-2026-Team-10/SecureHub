#!/bin/sh
# Renders the application charts (securehub, securehub-data) with every
# environment's values into <out-dir>/<env>/, so the Trivy IaC scan in CI Stage 4
# checks the manifests that are actually deployed. Trivy renders a chart itself
# only with its default values, and these charts need an environment's values.
# Placeholder host and image tags: only the manifests matter here. Needs Helm.
# It then fails if a ConfigMap key looks like a credential, because the Trivy
# exception for AVD-KSV-0109 in .trivyignore.yaml covers the whole rendered file.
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

# Credentials belong in Kubernetes Secrets. Only these reviewed keys may match
# the pattern: they are limits and a switch, not credentials.
ALLOWED='AI_MAX_OUTPUT_TOKENS AI_MONTHLY_TOKEN_BUDGET AI_REDACT_SECRETS'
found=$(awk '/^---/{c=0;d=0} /^kind: ConfigMap/{c=1} c&&/^data:/{d=1;next} c&&d&&/^[^ ]/{d=0}
  c&&d&&/^  [A-Za-z_][A-Za-z0-9_.-]*:/{sub(/^  /,"");sub(/:.*/,"");print}' "$OUT"/*/*.yaml |
  grep -iE 'TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE|API_?KEY|_KEY$' | sort -u)
bad=""
for key in $found; do
  case " $ALLOWED " in *" $key "*) ;; *) bad="$bad $key" ;; esac
done
if [ -n "$bad" ]; then
  echo "ConfigMap keys that look like credentials (move them to a Secret):$bad" >&2
  exit 1
fi
echo "ConfigMap keys checked: no credential-like keys outside the reviewed list"
