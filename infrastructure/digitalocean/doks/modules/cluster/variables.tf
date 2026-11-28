variable "environment" {
  description = "Environment name, for example preprod or prod."
  type        = string
}

variable "name" {
  description = "Name of the cluster, VPC, project and node tag."
  type        = string
}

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
  default     = "sunday"
}

variable "maintenance_start_time" {
  description = "Start of the maintenance window, UTC (HH:MM)."
  type        = string
  default     = "18:00"
}

variable "region" {
  description = "DigitalOcean region slug."
  type        = string
}

variable "vpc_ip_range" {
  description = "Private range for the VPC. Must not overlap the DOKS pod (10.244.0.0/16) or service (10.245.0.0/16) ranges."
  type        = string
}

variable "kubernetes_version_prefix" {
  description = "Minor version to track; the latest patch release of it is used."
  type        = string
  default     = "1.37."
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

variable "public_ports" {
  description = "TCP ports opened to the internet on the nodes (Traefik hostPort for HTTP-01 and HTTPS)."
  type        = list(string)
  default     = ["80", "443"]
}
