terraform {
  required_version = ">= 1.8.0"

  required_providers {
    digitalocean = { source = "digitalocean/digitalocean", version = "~> 2.109" }
  }

  # CI points `path` at a checkout of the `tfstate` branch with -backend-config.
  backend "local" {}

  # The state file is committed to the orphan `tfstate` branch, so it must never
  # be written in plain text. `enforced` makes tofu refuse unencrypted state/plans.
  encryption {
    key_provider "pbkdf2" "passphrase" {
      passphrase = var.state_passphrase
    }

    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.passphrase
    }

    state {
      method   = method.aes_gcm.state
      enforced = true
    }

    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }
}

provider "digitalocean" {
  token = var.do_token
}
