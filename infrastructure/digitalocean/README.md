# DigitalOcean deployment

The prepared topology is one 4-vCPU/8-GB Droplet, VPC, firewall, backups, monitoring, and DNS. It is cost-conscious for a capstone but not highly available. The hosted Compose definition includes both Semgrep and ZAP workers, but scanner isolation is insufficient for untrusted public multi-tenancy. Run `./scripts/validate-deployment.sh` to check Compose interpolation, required services, and Terraform formatting without creating cloud resources. This is a static check, not a hosted smoke test.

Terraform creates billable resources and DNS changes; review `./scripts/local_setup/securehub cloud plan` and explicitly run apply only after authorization. Secret injection, registry publishing, TLS proxy configuration, remote Compose deployment, and smoke tests remain to be implemented, so `cloud deploy` intentionally refuses to claim deployment readiness. Do not put a production token into `.env.cloud.example` or commit `.env.cloud`.
