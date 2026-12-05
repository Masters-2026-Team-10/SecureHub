# Tasks

## 1. Shared Compose base

- [ ] 1.1 Extract common service definitions (services, networks, volumes, health checks, common dependency relationships, common image naming) into `infrastructure/compose.yml` as the canonical base
- [ ] 1.2 Ensure base owns only settings identical across local and production; exclude environment-specific fields (builds, dev ports, published images, Caddy, migrations)

## 2. Local overlay

- [ ] 2.1 Reduce `infrastructure/local/compose.yml` to local-only additions: local builds, host-facing development ports, local-only fixture and acceptance services, local-only resource limits
- [ ] 2.2 Verify local-only fixture/acceptance services and host-published dev ports do not appear when composing base + production overlay

## 3. Production overlay

- [ ] 3.1 Reduce `infrastructure/digitalocean/compose.production.yml` to production-only values: published image selection via `SECUREHUB_REGISTRY`/`IMAGE_VERSION`, Caddy/TLS, migration ordering, production environment values, Caddy bind mount relative to base project directory
- [ ] 3.2 Verify production render includes Caddy and migrations, uses published images, contains no local build directives or local fixture services

## 4. Update consumers of Compose manifests

- [ ] 4.1 Update deployment workflow to upload base + production overlay under `/opt/securehub/infrastructure/`; run Compose from `/opt/securehub` with the two files; preserve migration directory and env file at existing deployment locations
- [ ] 4.2 Update `scripts/deploy-droplet.sh` (single-Droplet flow) and static deployment validator for the new composition model
- [ ] 4.3 Update local launchers (POSIX and PowerShell) to `docker compose -f infrastructure/compose.yml -f infrastructure/local/compose.yml`
- [ ] 4.4 Update tests asserting Compose paths, README, and deployment docs to reference the new composition commands
- [ ] 4.5 Confirm no active invocation uses either former standalone manifest as a complete stack

## 5. Validate both stacks

- [ ] 5.1 Run `docker compose config` for local (base + local overlay) and production (base + production overlay); verify expected service set, network membership, dependency ordering, image names, runtime commands
- [ ] 5.2 Verify production contains no local build directives or local fixture services; local retains dev ports and fixtures
- [ ] 5.3 Verify both registry-backed deploy/rollback and single-Droplet deployment use the composed production model successfully
