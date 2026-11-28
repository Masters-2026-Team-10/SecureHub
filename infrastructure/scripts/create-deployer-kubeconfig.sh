#!/bin/sh
# One-time setup after the cluster exists: stores a kubeconfig for the
# namespaced securehub-deployer account in the PREPROD_KUBECONFIG_DEPLOYER
# repository secret. The credential is never printed.
#
# Needs doctl (authenticated with a token that has kubernetes:access_cluster),
# kubectl, gh (logged in with access to the repository) and jq.
#
# Usage: infrastructure/scripts/create-deployer-kubeconfig.sh
set -eu

CLUSTER=${CLUSTER:-securehub-preprod}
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

gh secret set PREPROD_KUBECONFIG_DEPLOYER --repo "$REPOSITORY" < "$work/deployer"
echo "PREPROD_KUBECONFIG_DEPLOYER updated (namespace $NAMESPACE only)."
