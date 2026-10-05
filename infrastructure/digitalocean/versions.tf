terraform {
  required_version = ">= 1.5.0"
  required_providers {
    digitalocean = { source = "digitalocean/digitalocean", version = "~> 2.43" }
  }
  # Remote state so CI runs share a single source of truth. The bucket and
  # region are supplied at init time (see backend.hcl.example) and the
  # DigitalOcean Spaces credentials come from the environment:
  #   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
  backend "s3" {
    key                         = "securehub/digitalocean/terraform.tfstate"
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_metadata_api_check     = true
    skip_requesting_account_id  = true
  }
}
provider "digitalocean" { token = var.do_token }
