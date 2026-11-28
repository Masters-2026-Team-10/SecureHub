variable "do_token" {
  description = "DigitalOcean API token with the scopes listed in docs/design-docs/preprod-one-time-setup.md."
  type        = string
  sensitive   = true
}

variable "state_passphrase" {
  description = "Passphrase that encrypts the state and plan files."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.state_passphrase) >= 16
    error_message = "state_passphrase must be at least 16 characters."
  }
}

variable "name" {
  description = "Name of the cluster, VPC, project and node tag."
  type        = string
  default     = "securehub-preprod"
}

variable "region" {
  description = "DigitalOcean region slug."
  type        = string
  default     = "sgp1"
}

variable "vpc_ip_range" {
  description = "Private range for the VPC. Must not overlap the DOKS pod (10.244.0.0/16) or service (10.245.0.0/16) ranges."
  type        = string
  default     = "10.40.0.0/20"
}

variable "kubernetes_version_prefix" {
  description = "Minor version to track; the latest patch release of it is used."
  type        = string
  default     = "1.37."
}

variable "node_size" {
  description = "Droplet size slug for the single node pool."
  type        = string
  default     = "s-4vcpu-8gb"
}

variable "min_nodes" {
  description = "Minimum nodes the autoscaler keeps."
  type        = number
  default     = 1
}

variable "max_nodes" {
  description = "Maximum nodes the autoscaler may add while scanners run."
  type        = number
  default     = 2

  validation {
    condition     = var.max_nodes >= var.min_nodes
    error_message = "max_nodes must be greater than or equal to min_nodes."
  }
}

variable "public_ports" {
  description = "TCP ports opened to the internet on the nodes (Traefik hostPort for HTTP-01 and HTTPS)."
  type        = list(string)
  default     = ["80", "443"]
}
