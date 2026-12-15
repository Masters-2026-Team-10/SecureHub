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

# DigitalOcean deletes a cluster's nodes in the background after the cluster
# delete returns, and refuses to delete a VPC that still has members (409; the
# provider does not retry it). The cluster depends on this resource, so on a
# destroy it runs after the cluster delete and before the VPC delete, and
# waits until the VPC is empty. It does nothing on create or update.
resource "terraform_data" "vpc_empty_before_delete" {
  input = digitalocean_vpc.this.id

  provisioner "local-exec" {
    when        = destroy
    interpreter = ["/bin/sh", "-c"]
    environment = { VPC_ID = self.output }
    command     = <<-EOT
      for attempt in $(seq 1 90); do
        members=$(curl -fsS --max-time 30 -H "Authorization: Bearer $TF_VAR_do_token" \
          "https://api.digitalocean.com/v2/vpcs/$VPC_ID/members?per_page=200" | jq '.members | length')
        members=$${members:-unknown}
        [ "$members" = 0 ] && exit 0
        echo "VPC $VPC_ID still has $members member(s); waiting for the deleted cluster's nodes to leave."
        sleep 10
      done
      echo "VPC $VPC_ID still has members after 15 minutes." >&2
      exit 1
    EOT
  }
}

resource "digitalocean_kubernetes_cluster" "this" {
  name     = local.name
  region   = var.region
  version  = data.digitalocean_kubernetes_versions.current.latest_version
  vpc_uuid = digitalocean_vpc.this.id

  depends_on = [terraform_data.vpc_empty_before_delete, terraform_data.project_empty_before_delete]

  ha                   = false
  auto_upgrade         = true
  surge_upgrade        = true
  registry_integration = false

  # Asks DigitalOcean to delete what it associates with the cluster (load
  # balancers, snapshots). It did not delete the volumes Kubernetes created
  # (tested 2026-12-06), so project_empty_before_delete deletes those. The
  # provider reads this from state, so a change takes effect after an apply.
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
      protocol   = "tcp"
      port_range = inbound_rule.value
      # Only the ports in var.public_ports (80 and 443) for Traefik.
      #trivy:ignore:AVD-DIG-0001
      source_addresses = ["0.0.0.0/0", "::/0"]
    }
  }

  depends_on = [digitalocean_kubernetes_cluster.this]
}

# The environment's DigitalOcean project groups its cluster, volumes and
# billing. DigitalOcean adds the volumes Kubernetes creates to the cluster's
# project and removes them only with the cluster, so:
# - the cluster is attached with digitalocean_project_resources, which manages
#   only that attachment, not the project's whole resource list (which the
#   added volumes would otherwise make drift on every plan);
# - on destroy, the project is deleted last, after the wait step below has
#   seen it empty (DigitalOcean refuses to delete a project with resources).
resource "digitalocean_project" "this" {
  name        = local.name
  description = "SecureHub ${var.environment} on DigitalOcean Kubernetes."
  purpose     = "Web Application"
}

# Does nothing on create or update. The cluster depends on it, so on destroy
# it runs after the cluster delete and before the project delete. It deletes
# the volumes the DigitalOcean CSI driver created in this project (RabbitMQ,
# ACME certificates, PostgreSQL when it runs in the cluster) once they are
# detached, and waits until the project is empty. A rebuilt cluster never
# reattaches old volumes, so keeping them would only cost money. Anything else
# in the project is left alone, and the destroy then stops here.
# The project's resource list lags behind deletes: a cluster that is already
# gone can reappear in it for a while. Deleting the project moves what that
# list holds to the default project, which then fails with 404 "could not find
# cluster". So the project must list as empty on 3 checks in a row, 10s apart.
resource "terraform_data" "project_empty_before_delete" {
  input = digitalocean_project.this.id

  provisioner "local-exec" {
    when        = destroy
    interpreter = ["/bin/sh", "-c"]
    environment = { PROJECT_ID = self.output }
    command     = <<-EOT
      api() { curl -fsS --max-time 30 -H "Authorization: Bearer $TF_VAR_do_token" "$@" "https://api.digitalocean.com/v2/$path"; }
      empty_checks=0
      for attempt in $(seq 1 90); do
        path="projects/$PROJECT_ID/resources?per_page=200"
        if ! body=$(api); then
          echo "Could not list project $PROJECT_ID; retrying."
          sleep 10
          continue
        fi
        urns=$(printf '%s' "$body" | jq -r '.resources[].urn')
        if [ -z "$urns" ]; then
          empty_checks=$((empty_checks + 1))
          [ "$empty_checks" -ge 3 ] && exit 0
          echo "Project $PROJECT_ID is empty ($empty_checks of 3 checks); confirming."
          sleep 10
          continue
        fi
        empty_checks=0
        for urn in $urns; do
          case "$urn" in do:volume:*) ;; *) continue ;; esac
          path="volumes/$${urn#do:volume:}"
          volume=$(api) || continue
          if [ "$(printf '%s' "$volume" | jq -r '.volume.description')" = "Created by DigitalOcean CSI driver" ] &&
             [ "$(printf '%s' "$volume" | jq '.volume.droplet_ids | length')" = 0 ]; then
            api -X DELETE >/dev/null && echo "Deleted volume $(printf '%s' "$volume" | jq -r '.volume.name')."
          fi
        done
        echo "Project $PROJECT_ID still has: $(printf '%s' "$urns" | tr '\n' ' ')- waiting."
        sleep 10
      done
      echo "Project $PROJECT_ID still has resources after 15 minutes." >&2
      exit 1
    EOT
  }
}

resource "digitalocean_project_resources" "cluster" {
  project   = digitalocean_project.this.id
  resources = [digitalocean_kubernetes_cluster.this.urn]
}
