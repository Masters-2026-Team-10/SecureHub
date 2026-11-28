output "cluster_id" {
  description = "DOKS cluster ID."
  value       = module.cluster.cluster_id
}

output "cluster_name" {
  description = "DOKS cluster name."
  value       = module.cluster.cluster_name
}

output "cluster_endpoint" {
  description = "Kubernetes API server URL."
  value       = module.cluster.cluster_endpoint
}

output "kubernetes_version" {
  description = "Kubernetes version the cluster runs."
  value       = module.cluster.kubernetes_version
}

output "vpc_id" {
  description = "VPC the cluster nodes use."
  value       = module.cluster.vpc_id
}

output "node_tag" {
  description = "Droplet tag on every node; the public web firewall targets it."
  value       = module.cluster.node_tag
}
