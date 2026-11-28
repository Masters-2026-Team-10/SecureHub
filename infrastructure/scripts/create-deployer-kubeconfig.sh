#!/bin/sh
# One-time setup after an environment's cluster exists: stores a kubeconfig for
# the namespaced securehub-deployer account in the <ENV>_KUBECONFIG_DEPLOYER
# repository secret (PREPROD_KUBECONFIG_DEPLOYER for preprod). The credential
# is never printed.
#
# Needs doctl (authenticated with a token that has kubernetes:access_cluster),
# kubectl, gh (logged in with access to the repository) and jq.
#
# Usage: infrastructure/scripts/create-deployer-kubeconfig.sh <environment>
set -eu

ENVIRONMENT=${1:-}
case "$ENVIRONMENT" in
  ''|*[!a-z0-9-]*) echo "usage: $0 <environment>   (for example: $0 preprod)" >&2; exit 2 ;;
esac
SECRET_NAME="$(printf '%s' "$ENVIRONMENT" | tr 'a-z-' 'A-Z_')_KUBECONFIG_DEPLOYER"
CLUSTER=${CLUSTER:-securehub-$ENVIRONMENT}
NAMESPACE=securehub
ACCOUNT=securehub-deployer
REPOSITORY=${REPOSITORY:-Masters-2026-Team-10/SecureHub}

for tool in doctl kubectl gh jq; do
  command -v "$tool" >/dev/null 2>&1 || { echo "$tool is required" >&2; exit 1; }
done

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077

# Short-lived admin access, only to read the deployer token.
doctl kubernetes cluster kubeconfig show "$CLUSTER" --expiry-seconds 600 > "$work/admin"
export KUBECONFIG="$work/admin"

server=$(kubectl config view --raw -o jsonpath='{.clusters[0].cluster.server}')
kubectl get secret "$ACCOUNT-token" -n "$NAMESPACE" -o json > "$work/secret.json"
token=$(jq -r '.data.token' "$work/secret.json" | base64 -d)
ca=$(jq -r '.data["ca.crt"]' "$work/secret.json")
[ -n "$token" ] && [ -n "$ca" ] || { echo "The $ACCOUNT token is not ready; run workflow 08 apply first." >&2; exit 1; }

cat > "$work/deployer" <<KUBECONFIG
apiVersion: v1
kind: Config
clusters:
  - name: $CLUSTER
    cluster:
      server: $server
      certificate-authority-data: $ca
users:
  - name: $ACCOUNT
    user:
      token: $token
contexts:
  - name: $ACCOUNT
    context: {cluster: $CLUSTER, user: $ACCOUNT, namespace: $NAMESPACE}
current-context: $ACCOUNT
KUBECONFIG

KUBECONFIG="$work/deployer" kubectl auth can-i create deployments -n "$NAMESPACE" >/dev/null \
  || { echo "The deployer credential cannot deploy to $NAMESPACE." >&2; exit 1; }
if KUBECONFIG="$work/deployer" kubectl auth can-i create namespaces >/dev/null 2>&1; then
  echo "The deployer credential has cluster-wide rights; refusing to store it." >&2
  exit 1
fi

gh secret set "$SECRET_NAME" --repo "$REPOSITORY" < "$work/deployer"
echo "$SECRET_NAME updated (namespace $NAMESPACE only)."
