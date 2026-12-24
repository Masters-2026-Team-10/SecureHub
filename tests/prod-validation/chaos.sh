#!/bin/sh
# Self-healing and scan-worker scaling on a deployed environment.
#   1. Deletes the platform-api pod and measures, from outside the cluster, how
#      long the public API is unavailable until Kubernetes has replaced the pod.
#   2. Records the KEDA ScaledObjects and watches the Semgrep and ZAP workers
#      scale back to 0 once their queues are empty.
# Changes nothing else; needs kubectl pointed at the environment's cluster.
# Usage: tests/prod-validation/chaos.sh <host> <out-dir>
set -eu
HOST=${1:?host, e.g. securehub-preprod.duckdns.org}
OUT=${2:?output directory}
NS=securehub
mkdir -p "$OUT"
log="$OUT/resilience.txt"
: > "$log"
say() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*" | tee -a "$log"; }

say "== 1. platform-api pod replaced after deletion"
kubectl -n "$NS" get deploy platform-api -o jsonpath='{"replicas="}{.spec.replicas}{"\n"}' | tee -a "$log"
old=$(kubectl -n "$NS" get pod -l app.kubernetes.io/name=platform-api -o jsonpath='{.items[0].metadata.name}')
say "deleting pod $old"
kubectl -n "$NS" delete pod "$old" --wait=false >> "$log"
start=$(date +%s); failures=0; checks=0; first_ok=""
while :; do
  code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' "https://$HOST/api/v1/auth/config" || true)
  checks=$((checks + 1))
  if [ "$code" = 200 ]; then
    ready=$(kubectl -n "$NS" get pod -l app.kubernetes.io/name=platform-api \
      -o jsonpath='{range .items[*]}{.metadata.name}={.status.containerStatuses[0].ready} {end}')
    case "$ready" in *"$old"*) ;; *=true*) first_ok=$(( $(date +%s) - start )); break ;; esac
  else
    failures=$((failures + 1))
  fi
  [ $(( $(date +%s) - start )) -gt 300 ] && break
  sleep 1
done
say "API checks: $checks, failed: $failures; new pod ready and API answering after ${first_ok:-timeout} s"
kubectl -n "$NS" get pod -l app.kubernetes.io/name=platform-api -o wide | tee -a "$log"

say "== 2. scan workers scale to 0 when their queues are empty (KEDA)"
kubectl -n "$NS" get scaledobject -o wide | tee -a "$log"
kubectl -n "$NS" get scaledobject -o jsonpath='{range .items[*]}{.metadata.name}: min={.spec.minReplicaCount} max={.spec.maxReplicaCount} cooldown={.spec.cooldownPeriod}s{"\n"}{end}' | tee -a "$log"
start=$(date +%s)
while :; do
  line=$(kubectl -n "$NS" get deploy semgrep-worker zap-worker -o jsonpath='{range .items[*]}{.metadata.name}={.spec.replicas} {end}')
  say "replicas: $line"
  case "$line" in *"=1"*|*"=2"*) ;; *) break ;; esac
  [ $(( $(date +%s) - start )) -gt 900 ] && { say "still running after 15 min"; break; }
  sleep 30
done
say "workers at 0 after $(( $(date +%s) - start )) s"
kubectl -n "$NS" get events --sort-by=.lastTimestamp | grep -iE 'keda|scaled|platform-api' | tail -30 >> "$log" || true
