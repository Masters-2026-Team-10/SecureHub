#!/usr/bin/env bash
# Read-only evidence of the security of a running preprod: DigitalOcean firewall
# rules and cluster settings, TLS certificate, HTTP headers, open ports and the
# Kubernetes security settings. Needs doctl authenticated to the project (read
# access) and kubectl. Writes text files to <out-dir>; no secret is printed.
# Usage: tests/live/collect-preprod-evidence.sh <out-dir> [cluster] [host]
set -euo pipefail
out=${1:?output directory}; cluster=${2:-securehub-preprod}; host=${3:-securehub-preprod.duckdns.org}
mkdir -p "$out"
kubeconfig=$(mktemp); trap 'rm -f "$kubeconfig"' EXIT
stamp() { echo "# $1 - $(date -u +%Y-%m-%dT%H:%M:%SZ)"; }

{ stamp "DigitalOcean firewalls (doctl compute firewall list)"
  doctl compute firewall list -o json | jq '[.[] | {name, status, tags, droplet_count: (.droplet_ids | length),
    inbound_rules: [.inbound_rules[] | {protocol, ports, sources: (.sources | {addresses, tags, droplet_ids: (.droplet_ids // [] | length), load_balancer_uids, kubernetes_ids})}],
    outbound_rules: [.outbound_rules[] | {protocol, ports, destinations: (.destinations | {addresses, tags})}]}]'
} > "$out/firewall-rules.json"

{ stamp "DOKS cluster settings (doctl kubernetes cluster get)"
  doctl kubernetes cluster get "$cluster" -o json | jq '.[0] | {name, region, version, ha, auto_upgrade, surge_upgrade, vpc_uuid, cluster_subnet, service_subnet,
    maintenance_policy, node_pools: [.node_pools[] | {name, size, auto_scale, min_nodes, max_nodes, count}]}'
} > "$out/cluster-settings.json"

{ stamp "TLS certificate of https://$host (openssl s_client)"
  echo | openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
  echo; echo "Protocol and cipher:"; echo | openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null | grep -E "^ *(Protocol|Cipher) *:" || true
  echo; echo "TLS 1.1 refused?"; if echo | openssl s_client -connect "$host:443" -servername "$host" -tls1_1 >/dev/null 2>&1; then echo "accepted"; else echo "refused"; fi
} > "$out/tls-certificate.txt"

{ stamp "HTTP headers (curl -sI)"
  echo "\$ curl -sI http://$host/"; curl -sI "http://$host/" | tr -d '\r'
  echo "\$ curl -sI https://$host/"; curl -sI "https://$host/" | tr -d '\r'
} > "$out/http-headers.txt"

doctl kubernetes cluster kubeconfig show "$cluster" > "$kubeconfig"
k() { kubectl --kubeconfig "$kubeconfig" "$@"; }
{ stamp "TCP ports on each node's public address from the internet (nc -z, 3 s timeout)"
  for node_ip in $(k get nodes -o jsonpath='{.items[*].status.addresses[?(@.type=="ExternalIP")].address}'); do
    echo "node $node_ip"
    for port in 22 80 443 2379 6443 10250 10255 30000 31000 32767; do
      if nc -z -G 3 "$node_ip" "$port" 2>/dev/null; then echo "  $port open"; else echo "  $port closed or filtered"; fi
    done
  done
} > "$out/node-ports.txt"
{ stamp "Kubernetes security settings (kubectl, read-only)"
  echo "\$ kubectl get nodes"; k get nodes -o wide
  echo; echo "\$ kubectl get namespace securehub --show-labels"; k get namespace securehub --show-labels
  echo; echo "\$ kubectl get networkpolicy -A"; k get networkpolicy -A
  echo; echo "Pod security context per container (securehub, securehub data):"
  k get pods -n securehub -o json | jq -r '.items[] | .metadata.name as $p | (.spec.securityContext // {}) as $ps | .spec.containers[] |
    "\($p)/\(.name): runAsNonRoot=\(.securityContext.runAsNonRoot // $ps.runAsNonRoot // "-") readOnlyRootFilesystem=\(.securityContext.readOnlyRootFilesystem // false) allowPrivilegeEscalation=\(.securityContext.allowPrivilegeEscalation | if . == null then "-" else tostring end) drop=\(.securityContext.capabilities.drop // [] | join(",")) add=\(.securityContext.capabilities.add // [] | join(","))"'
  echo; echo "\$ kubectl get ingress -A"; k get ingress -A
  echo; echo "\$ kubectl get scaledobject -n securehub"; k get scaledobject -n securehub 2>/dev/null || true
} > "$out/kubernetes-security.txt"
echo "evidence written to $out"
