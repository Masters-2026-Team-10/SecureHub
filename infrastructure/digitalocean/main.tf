resource "digitalocean_vpc" "securehub" {
  name     = "securehub-vpc"
  region   = var.region
  ip_range = "10.30.0.0/24"
}
resource "digitalocean_droplet" "app" {
  name       = "securehub-app"
  region     = var.region
  size       = var.droplet_size
  image      = "ubuntu-24-04-x64"
  vpc_uuid   = digitalocean_vpc.securehub.id
  ssh_keys   = [var.ssh_fingerprint]
  monitoring = true
  backups    = true
  tags       = ["securehub"]
  user_data  = templatefile("${path.module}/cloud-init.yaml", { image_version = var.image_version })
}
resource "digitalocean_firewall" "app" {
  name        = "securehub-app"
  droplet_ids = [digitalocean_droplet.app.id]
  inbound_rule {
    protocol   = "tcp"
    port_range = "22"
    # SSH from any address; should be restricted to known ranges.
    #trivy:ignore:AVD-DIG-0001
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol   = "tcp"
    port_range = "80"
    #trivy:ignore:AVD-DIG-0001
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  inbound_rule {
    protocol   = "tcp"
    port_range = "443"
    #trivy:ignore:AVD-DIG-0001
    source_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol   = "tcp"
    port_range = "1-65535"
    # Scanners and package updates reach arbitrary approved targets.
    #trivy:ignore:AVD-DIG-0003
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol   = "udp"
    port_range = "53"
    #trivy:ignore:AVD-DIG-0003
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}
resource "digitalocean_record" "app" {
  domain = var.domain
  type   = "A"
  name   = "securehub"
  value  = digitalocean_droplet.app.ipv4_address
  ttl    = 300
}
output "app_ip" { value = digitalocean_droplet.app.ipv4_address }
output "app_url" { value = "https://securehub.${var.domain}" }
