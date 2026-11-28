variable "do_token" {
  description = "DigitalOcean API token (PREPROD_DIGITALOCEAN_TOKEN) with the scopes in docs/design-docs/preprod-one-time-setup.md."
  type        = string
  sensitive   = true
}

variable "state_passphrase" {
  description = "Passphrase that encrypts the state and plan files (PREPROD_TOFU_STATE_PASSPHRASE)."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.state_passphrase) >= 16
    error_message = "state_passphrase must be at least 16 characters."
  }
}

variable "region" {
  description = "DigitalOcean region slug (PREPROD_DO_REGION)."
  type        = string
  default     = "sgp1"
}
