#!/bin/sh
# Verifies an environment's cluster after an infrastructure apply. Runs with
# the short-lived admin kubeconfig in KUBECONFIG; reads only, changes nothing.
# Prints one line per check and fails if any check fails.
#
# Usage: verify-cluster.sh <environment>
set -u

environment=${1:?usage: verify-cluster.sh <environment>}
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
# The pod-security level this environment's values ask for.
expected_level=$(awk '/^podSecurity:/ {print $2}' "$root/infrastructure/kubernetes/environments/$environment/values-cluster-bootstrap.yaml")

failures=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; echo "::error::$1"; failures=$((failures + 1)); }
check() { label=$1; shift; if "$@" >/dev/null 2>&1; then pass "$label"; else fail "$label"; fi; }

ready_nodes=$(kubectl get nodes --no-headers 2>/dev/null | awk '$2 == "Ready"' | wc -l | tr -d ' ')
if [ "${ready_nodes:-0}" -ge 1 ]; then pass "$ready_nodes node(s) Ready"; else fail "no node is Ready"; fi

for namespace in kube-system keda traefik; do
  check "all pods Ready in $namespace" kubectl wait --for=condition=Ready pod --all -n "$namespace" --timeout=180s
done

check "KEDA external metrics API available" \
  kubectl wait --for=condition=Available apiservice/v1beta1.external.metrics.k8s.io --timeout=120s

level=$(kubectl get namespace securehub -o jsonpath='{.metadata.labels.pod-security\.kubernetes\.io/enforce}' 2>/dev/null)
if [ -n "$level" ] && [ "$level" = "$expected_level" ]; then
  pass "securehub namespace enforces pod security '$level'"
else
  fail "securehub namespace pod security is '${level:-missing}', expected '${expected_level:-unset}'"
fi
check "default-deny network policy in securehub" kubectl get networkpolicy default-deny -n securehub
token=$(kubectl get secret securehub-deployer-token -n securehub -o jsonpath='{.data.token}' 2>/dev/null)
if [ -n "$token" ]; then pass "deployer token issued"; else fail "deployer token not issued"; fi
unset token
check "Traefik ingress class present" kubectl get ingressclass traefik

# From the internet: the firewall and Traefik's hostPort answer on the IP of the
# node Traefik runs on (DuckDNS points there; other nodes have no listener).
traefik_node=$(kubectl get pods -n traefik -l app.kubernetes.io/name=traefik \
  -o jsonpath='{.items[0].spec.nodeName}' 2>/dev/null)
node_ip=$(kubectl get node "${traefik_node:-none}" \
  -o jsonpath='{.status.addresses[?(@.type=="ExternalIP")].address}' 2>/dev/null)
if [ -n "$node_ip" ]; then
  # curl prints 000 itself when nothing answers.
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "http://$node_ip/" 2>/dev/null) || true
  code=${code:-000}
  case "$code" in
    000) fail "node $node_ip does not answer on port 80 (firewall or Traefik hostPort)" ;;
    *) pass "node $node_ip answers on port 80 through Traefik (HTTP $code)" ;;
  esac
  if curl -sk -o /dev/null --max-time 15 "https://$node_ip/" 2>/dev/null; then
    pass "node $node_ip answers on port 443"
  else
    fail "node $node_ip does not answer on port 443"
  fi
else
  fail "Traefik's node has no external IP"
fi

if [ "$failures" -gt 0 ]; then
  echo "Cluster verification ($environment): $failures check(s) failed"
  exit 1
fi
echo "Cluster verification ($environment): PASS"
