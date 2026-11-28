# Set by the workflow from the environment folder name (-var environment=<env>),
# never in values.tfvars.
variable "environment" {
  description = "Environment name, for example preprod or prod."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]*$", var.environment))
    error_message = "environment must be lower-case letters, digits and dashes."
  }
}

# Secrets, from TF_VAR_do_token and TF_VAR_state_passphrase, never in values.tfvars.
variable "do_token" {
  description = "DigitalOcean API token (<ENV>_DIGITALOCEAN_TOKEN) with the scopes in docs/design-docs/preprod-one-time-setup.md."
  type        = string
  sensitive   = true
}

variable "state_passphrase" {
  description = "Passphrase that encrypts the state and plan files (<ENV>_TOFU_STATE_PASSPHRASE)."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.state_passphrase) >= 16
    error_message = "state_passphrase must be at least 16 characters."
  }
}

# Environment values, from environments/<env>/values.tfvars.

variable "project_environment" {
  description = "DigitalOcean project environment: Development, Staging or Production."
  type        = string

  validation {
    condition     = contains(["Development", "Staging", "Production"], var.project_environment)
    error_message = "project_environment must be Development, Staging or Production."
  }
}

variable "maintenance_day" {
  description = "Day of the weekly maintenance window for automatic upgrades."
  type        = string
}

variable "maintenance_start_time" {
  description = "Start of the maintenance window, UTC (HH:MM)."
  type        = string
}

variable "region" {
  description = "DigitalOcean region slug."
  type        = string

  validation {
    condition     = can(regex("^[a-z]{3}[0-9]$", var.region))
    error_message = "region must be a region slug such as sgp1."
  }
}

variable "vpc_ip_range" {
  description = "Private range for the VPC. Must not overlap the DOKS pod (10.244.0.0/16) or service (10.245.0.0/16) ranges."
  type        = string
}

variable "kubernetes_version_prefix" {
  description = "Minor version to track; the latest patch release of it is used."
  type        = string
}

variable "node_size" {
  description = "Droplet size slug for the single node pool."
  type        = string
}

variable "min_nodes" {
  description = "Minimum nodes the autoscaler keeps."
  type        = number
}

variable "max_nodes" {
  description = "Maximum nodes the autoscaler may add while scanners run."
  type        = number

  validation {
    condition     = var.max_nodes >= var.min_nodes
    error_message = "max_nodes must be greater than or equal to min_nodes."
  }
}

# Same for every environment.
variable "public_ports" {
  description = "TCP ports opened to the internet on the nodes (Traefik hostPort for HTTP-01 and HTTPS)."
  type        = list(string)
  default     = ["80", "443"]
}
