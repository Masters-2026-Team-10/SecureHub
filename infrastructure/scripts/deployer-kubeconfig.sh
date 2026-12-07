#!/bin/sh
# Writes a kubeconfig for the namespaced securehub-deployer account of an
# environment's cluster to <output>. Workflow 10 runs it on every deploy, so the
# credential always matches the current cluster, survives a destroy and
# re-create, and is never stored. The credential is never printed.
#
# A 10-minute admin login is used only to read the deployer token; the written
# kubeconfig must be able to deploy to the namespace and must not have
# cluster-wide rights, or nothing is written.
#
# Needs DIGITALOCEAN_TOKEN (kubernetes read and access_cluster), curl, jq and
# kubectl.
#
# Usage: infrastructure/scripts/deployer-kubeconfig.sh <environment> <output>
set -eu

ENVIRONMENT=${1:-}
OUTPUT=${2:-}
case "$ENVIRONMENT" in
  ''|*[!a-z0-9-]*) echo "usage: $0 <environment> <output>   (for example: $0 preprod /tmp/kubeconfig)" >&2; exit 2 ;;
esac
[ -n "$OUTPUT" ] || { echo "usage: $0 <environment> <output>" >&2; exit 2; }
: "${DIGITALOCEAN_TOKEN:?DIGITALOCEAN_TOKEN is required}"
CLUSTER=securehub-$ENVIRONMENT
NAMESPACE=securehub
ACCOUNT=securehub-deployer

for tool in curl jq kubectl; do
  command -v "$tool" >/dev/null 2>&1 || { echo "$tool is required" >&2; exit 1; }
done

api() {
  curl -fsS --max-time 30 -H "Authorization: Bearer $DIGITALOCEAN_TOKEN" "https://api.digitalocean.com/v2/$1"
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077

cluster_id=$(api "kubernetes/clusters?per_page=200" |
  jq -r --arg name "$CLUSTER" '.kubernetes_clusters[] | select(.name == $name) | .id')
[ -n "$cluster_id" ] || { echo "No cluster named $CLUSTER; run workflow 08 apply first." >&2; exit 1; }

# Short-lived admin access, only to read the deployer token.
api "kubernetes/clusters/$cluster_id/kubeconfig?expiry_seconds=600" > "$work/admin"

server=$(KUBECONFIG="$work/admin" kubectl config view --raw -o jsonpath='{.clusters[0].cluster.server}')
KUBECONFIG="$work/admin" kubectl get secret "$ACCOUNT-token" -n "$NAMESPACE" -o json > "$work/secret.json"
token=$(jq -r '.data.token // empty' "$work/secret.json" | base64 -d)
ca=$(jq -r '.data["ca.crt"] // empty' "$work/secret.json")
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
  echo "The deployer credential has cluster-wide rights; refusing to use it." >&2
  exit 1
fi

mv "$work/deployer" "$OUTPUT"
echo "Deployer credential for $CLUSTER written (namespace $NAMESPACE only)."
