# Preprod: one s-4vcpu-8gb node that autoscales to two while scanners run.
module "cluster" {
  source = "../../modules/cluster"

  environment         = "preprod"
  name                = "securehub-preprod"
  project_environment = "Staging"
  region              = var.region
  vpc_ip_range        = "10.40.0.0/20"
  node_size           = "s-4vcpu-8gb"
  min_nodes           = 1
  max_nodes           = 2
}

provider "digitalocean" {
  token = var.do_token
}
