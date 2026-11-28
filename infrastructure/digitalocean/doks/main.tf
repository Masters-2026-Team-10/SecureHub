data "digitalocean_kubernetes_versions" "current" {
  version_prefix = var.kubernetes_version_prefix
}

resource "digitalocean_vpc" "preprod" {
  name     = var.name
  region   = var.region
  ip_range = var.vpc_ip_range
}

resource "digitalocean_kubernetes_cluster" "preprod" {
  name     = var.name
  region   = var.region
  version  = data.digitalocean_kubernetes_versions.current.latest_version
  vpc_uuid = digitalocean_vpc.preprod.id

  ha                   = false
  auto_upgrade         = true
  surge_upgrade        = true
  registry_integration = false

  # Keep block-storage volumes (Postgres, RabbitMQ, ACME) when the cluster is
  # destroyed, so their data can be re-bound to a rebuilt cluster.
  destroy_all_associated_resources = false

  maintenance_policy {
    day        = "sunday"
    start_time = "18:00" # UTC, 02:00 in Singapore
  }

  node_pool {
    name       = "default"
    size       = var.node_size
    auto_scale = true
    min_nodes  = var.min_nodes
    max_nodes  = var.max_nodes
    tags       = [var.name]
  }
}

# DOKS manages its own worker firewall; this one only adds the public web ports
# Traefik binds with hostPort. Everything else stays closed to the internet.
resource "digitalocean_firewall" "public_web" {
  name = "${var.name}-public-web"
  tags = [var.name]

  dynamic "inbound_rule" {
    for_each = var.public_ports
    content {
      protocol         = "tcp"
      port_range       = inbound_rule.value
      source_addresses = ["0.0.0.0/0", "::/0"]
    }
  }

  depends_on = [digitalocean_kubernetes_cluster.preprod]
}

resource "digitalocean_project" "preprod" {
  name        = var.name
  description = "SecureHub preprod on DigitalOcean Kubernetes."
  purpose     = "Web Application"
  environment = "Staging"
  resources   = [digitalocean_kubernetes_cluster.preprod.urn]
}
