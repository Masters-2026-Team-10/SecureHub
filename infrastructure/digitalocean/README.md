# DigitalOcean deployment

The prepared topology is one 4-vCPU/8-GB Droplet, VPC, firewall, backups, monitoring, and DNS. It is cost-conscious for a capstone but not highly available. Scanner isolation is insufficient for untrusted public multi-tenancy. Terraform creates billable resources and DNS changes; review `./securehub cloud plan` and explicitly run apply only after authorization. Secret injection, registry publishing, TLS proxy configuration, remote Compose deployment, and smoke tests remain to be implemented, so `cloud deploy` intentionally refuses to claim deployment readiness.
