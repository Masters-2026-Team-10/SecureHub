locals {
  # Every resource is named after the environment, e.g. securehub-preprod.
  name = "securehub-${var.environment}"
}

data "digitalocean_kubernetes_versions" "current" {
  version_prefix = var.kubernetes_version_prefix
}

resource "digitalocean_vpc" "this" {
  name     = local.name
  region   = var.region
  ip_range = var.vpc_ip_range
}

resource "digitalocean_kubernetes_cluster" "this" {
  name     = local.name
  region   = var.region
  version  = data.digitalocean_kubernetes_versions.current.latest_version
  vpc_uuid = digitalocean_vpc.this.id

  ha                   = false
  auto_upgrade         = true
  surge_upgrade        = true
  registry_integration = false

  # Keep block-storage volumes (Postgres, RabbitMQ, ACME) when the cluster is
  # destroyed, so their data can be re-bound to a rebuilt cluster.
  destroy_all_associated_resources = false

  maintenance_policy {
    day        = var.maintenance_day
    start_time = var.maintenance_start_time
  }

  node_pool {
    name       = "default"
    size       = var.node_size
    auto_scale = true
    min_nodes  = var.min_nodes
    max_nodes  = var.max_nodes
    tags       = [local.name]
  }
}

# DOKS manages its own worker firewall; this one only adds the public web ports
# Traefik binds with hostPort. Everything else stays closed to the internet.
resource "digitalocean_firewall" "public_web" {
  name = "${local.name}-public-web"
  tags = [local.name]

  dynamic "inbound_rule" {
    for_each = var.public_ports
    content {
      protocol         = "tcp"
      port_range       = inbound_rule.value
      source_addresses = ["0.0.0.0/0", "::/0"]
    }
  }

  depends_on = [digitalocean_kubernetes_cluster.this]
}

resource "digitalocean_project" "this" {
  name        = local.name
  description = "SecureHub ${var.environment} on DigitalOcean Kubernetes."
  purpose     = "Web Application"
  environment = var.project_environment
  resources   = [digitalocean_kubernetes_cluster.this.urn]
}
