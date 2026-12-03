#!/bin/sh
# Verifies an environment's deploy with the namespaced deployer kubeconfig in
# KUBECONFIG. Checks workloads, autoscaling, HTTPS, the app's smoke test and
# scanner network isolation. Prints one line per check; fails if any fails.
#
# Usage: verify-deploy.sh <environment> <host> <platform-image>
set -u

environment=${1:?usage: verify-deploy.sh <environment> <host> <platform-image>}
host=${2:?usage: verify-deploy.sh <environment> <host> <platform-image>}
probe_image=${3:?usage: verify-deploy.sh <environment> <host> <platform-image>}
namespace=securehub
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
failures=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; echo "::error::$1"; failures=$((failures + 1)); }

# 1. Every always-on workload is rolled out (scanners are scaled by KEDA).
for deployment in $(kubectl get deploy -n "$namespace" -o name 2>/dev/null | grep -v -e semgrep-worker -e zap-worker); do
  if kubectl rollout status "$deployment" -n "$namespace" --timeout=180s >/dev/null 2>&1; then
    pass "${deployment#*/} rolled out"
  else
    fail "${deployment#*/} is not rolled out"
  fi
done
for statefulset in postgres rabbitmq; do
  if ! kubectl get "statefulset/$statefulset" -n "$namespace" >/dev/null 2>&1 && [ "$statefulset" = postgres ]; then
    pass "postgres not in the cluster (external database)"
    continue
  fi
  if kubectl rollout status "statefulset/$statefulset" -n "$namespace" --timeout=180s >/dev/null 2>&1; then
    pass "$statefulset ready"
  else
    fail "$statefulset is not ready"
  fi
done

# 2. KEDA can read both scanner queues.
for scaler in semgrep-worker zap-worker; do
  ready=$(kubectl get scaledobject "$scaler" -n "$namespace" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null)
  if [ "$ready" = True ]; then pass "KEDA scaler $scaler ready"; else fail "KEDA scaler $scaler is not ready (${ready:-missing})"; fi
done

# 3. Public HTTPS: DNS points here and the certificate is a valid Let's Encrypt one.
issuer=""
for _ in $(seq 1 20); do
  issuer=$(echo | openssl s_client -connect "$host:443" -servername "$host" -verify_return_error 2>/dev/null \
    | openssl x509 -noout -issuer 2>/dev/null)
  case "$issuer" in *"Let's Encrypt"*) break ;; esac
  sleep 15
done
case "$issuer" in
  *"Let's Encrypt"*) pass "https://$host has a valid Let's Encrypt certificate" ;;
  *) fail "https://$host has no valid Let's Encrypt certificate yet (${issuer:-no TLS answer})" ;;
esac

# 4. The application smoke test (UI shell, API through the proxy, telemetry route).
if BASE_URL="https://$host" "$root/scripts/smoke-test.sh" >/dev/null 2>&1; then
  pass "smoke test (UI, API proxy, telemetry route)"
else
  fail "smoke test failed: run BASE_URL=https://$host scripts/smoke-test.sh for details"
fi

# 5. A pod with the scanner network labels can reach what a scanner needs and
#    nothing else. It runs the platform image and is deleted afterwards.
probe=network-probe-$(date +%s)
kubectl run "$probe" -n "$namespace" --restart=Never --image="$probe_image" \
  --labels="securehub.io/rabbitmq-client=true,securehub.io/internet-egress=true,app.kubernetes.io/name=network-probe" \
  --overrides='{"spec":{"imagePullSecrets":[{"name":"ghcr-pull"}],"automountServiceAccountToken":false,"securityContext":{"runAsNonRoot":true,"runAsUser":65532,"seccompProfile":{"type":"RuntimeDefault"}}}}' \
  --command -- python -c '
import socket, time
time.sleep(10)  # let the network policy take effect for this new pod
def reachable(host, port):
    try:
        socket.create_connection((host, port), timeout=4).close()
        return True
    except OSError:
        return False
for label, host, port, expected in [
    ("platform API", "platform", 8000, True),
    ("RabbitMQ AMQP", "rabbitmq", 5672, True),
    ("public internet", "1.1.1.1", 443, True),
    ("PostgreSQL", "postgres", 5432, False),
    ("RabbitMQ management", "rabbitmq", 15672, False),
    ("cloud metadata endpoint", "169.254.169.254", 80, False),
]:
    actual = reachable(host, port)
    verdict = "PASS" if actual == expected else "FAIL"
    state = "reachable" if actual else "blocked"
    print(f"{verdict}  scanner network: {label} {state}")
' >/dev/null 2>&1
kubectl wait --for=jsonpath='{.status.phase}'=Succeeded "pod/$probe" -n "$namespace" --timeout=180s >/dev/null 2>&1
results=$(kubectl logs "$probe" -n "$namespace" 2>/dev/null)
kubectl delete pod "$probe" -n "$namespace" --wait=false >/dev/null 2>&1
if [ -z "$results" ]; then
  fail "scanner network probe produced no result"
else
  echo "$results"
  count=$(printf '%s\n' "$results" | grep -c '^FAIL')
  failures=$((failures + count))
  [ "$count" -eq 0 ] || echo "::error::scanner network isolation: $count check(s) failed"
fi

if [ "$failures" -gt 0 ]; then
  echo "Deploy verification ($environment): $failures check(s) failed"
  exit 1
fi
echo "Deploy verification ($environment): PASS"
