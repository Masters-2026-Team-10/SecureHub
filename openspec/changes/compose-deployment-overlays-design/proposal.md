# Proposal

## Why

Local and DigitalOcean Compose deployments currently duplicate the full service topology, creating drift between environments. Defining the common SecureHub service topology once in a shared base file and keeping only environment-specific configuration in overlays reduces drift while preserving runtime boundaries.

## What Changes

- Place the canonical base at `infrastructure/compose.yml` owning services, networks, volumes, health checks, common dependency relationships, and common image naming shared across environments.
- Keep `infrastructure/local/compose.yml` as the local overlay: local builds, host-facing development ports, local-only fixture and acceptance services.
- Keep `infrastructure/digitalocean/compose.production.yml` as the production overlay: published image selection, Caddy/TLS, migration ordering, production environment values.
- Update the deployment workflow, single-Droplet deploy script, static deployment validator, local launchers, tests asserting Compose paths, README, and deployment docs to use `docker compose -f base -f overlay` commands.
- Preserve existing service names, process commands, network membership, dependency ordering, and the `SECUREHUB_REGISTRY` / `IMAGE_VERSION` contract.

## Capabilities

### New Capabilities

- None. This is a deployment topology refactor; no application behavior changes.

### Modified Capabilities

- None. Non-goals explicitly exclude changing API contracts, container commands, environment-variable semantics, or internal service ports.

## Impact

- `infrastructure/compose.yml` — new shared Compose base
- `infrastructure/local/compose.yml` — local overlay (builds, dev ports, fixtures)
- `infrastructure/digitalocean/compose.production.yml` — production overlay (published images, Caddy, migrations)
- Deployment workflows, scripts, launchers, tests, README, deployment docs — updated Compose commands
