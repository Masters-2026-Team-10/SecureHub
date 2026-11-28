output "cluster_id" {
  description = "DOKS cluster ID, used by `doctl kubernetes cluster kubeconfig save`."
  value       = digitalocean_kubernetes_cluster.preprod.id
}

output "cluster_name" {
  description = "DOKS cluster name."
  value       = digitalocean_kubernetes_cluster.preprod.name
}

output "cluster_endpoint" {
  description = "Kubernetes API server URL."
  value       = digitalocean_kubernetes_cluster.preprod.endpoint
}

output "kubernetes_version" {
  description = "Kubernetes version the cluster runs."
  value       = digitalocean_kubernetes_cluster.preprod.version
}

output "vpc_id" {
  description = "VPC the cluster nodes use."
  value       = digitalocean_vpc.preprod.id
}

output "node_tag" {
  description = "Droplet tag on every node; the public web firewall targets it."
  value       = var.name
}
