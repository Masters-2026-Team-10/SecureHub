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

  timeouts {
    # DigitalOcean removes a deleted cluster's nodes in the background, and the
    # VPC cannot be deleted while they are still members; the provider retries
    # until this timeout (default 2 minutes, which a destroy has exceeded).
    delete = "10m"
  }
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

  # Destroying the cluster also deletes the volumes and load balancers
  # Kubernetes created for it (RabbitMQ, ACME certificates, and PostgreSQL when
  # it runs in the cluster). A rebuilt cluster never reattaches old volumes, so
  # keeping them would only cost money. The provider reads this from state, so
  # a change only takes effect after an apply.
  destroy_all_associated_resources = true

  maintenance_policy {
    day        = var.maintenance_day
    start_time = var.maintenance_start_time
  }

  node_pool {
    name       = "default"
    size       = var.node_size
    auto_scale = true
    # Start at the minimum; without node_count DigitalOcean creates the pool at
    # max_nodes and the autoscaler only shrinks it about 20 minutes later.
    node_count = var.min_nodes
    min_nodes  = var.min_nodes
    max_nodes  = var.max_nodes
    tags       = [local.name]
  }

  lifecycle {
    # After creation the autoscaler owns the node count.
    ignore_changes = [node_pool[0].node_count]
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

# The stack no longer manages a DigitalOcean project: DigitalOcean adds the
# volumes Kubernetes creates to the cluster's project, and a project can only
# be deleted once empty, so it blocked both apply and destroy. The cluster is
# now in the account's default project. Older state forgets the project without
# deleting it; delete it in the console once the cluster is gone.
removed {
  from = digitalocean_project.this

  lifecycle {
    destroy = false
  }
}
