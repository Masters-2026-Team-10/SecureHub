variable "do_token" {
  type      = string
  sensitive = true
}
variable "region" {
  type    = string
  default = "sgp1"
}
variable "droplet_size" {
  type    = string
  default = "s-4vcpu-8gb"
}
variable "ssh_fingerprint" { type = string }
variable "domain" { type = string }
variable "image_version" {
  type        = string
  description = "Immutable application release identifier"
}
