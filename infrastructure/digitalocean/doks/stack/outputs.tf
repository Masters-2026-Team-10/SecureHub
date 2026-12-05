output "cluster_id" {
  description = "DOKS cluster ID, used by `doctl kubernetes cluster kubeconfig save`."
  value       = digitalocean_kubernetes_cluster.this.id
}

output "cluster_name" {
  description = "DOKS cluster name."
  value       = digitalocean_kubernetes_cluster.this.name
}

output "cluster_endpoint" {
  description = "Kubernetes API server URL."
  value       = digitalocean_kubernetes_cluster.this.endpoint
}

output "kubernetes_version" {
  description = "Kubernetes version the cluster runs."
  value       = digitalocean_kubernetes_cluster.this.version
}

output "vpc_id" {
  description = "VPC the cluster nodes use."
  value       = digitalocean_vpc.this.id
}

output "node_tag" {
  description = "Droplet tag on every node; the public web firewall targets it."
  value       = local.name
}

output "region" {
  description = "DigitalOcean region the cluster runs in."
  value       = var.region
}

output "project_id" {
  description = "DigitalOcean project that holds the environment's cluster and volumes."
  value       = digitalocean_project.this.id
}
