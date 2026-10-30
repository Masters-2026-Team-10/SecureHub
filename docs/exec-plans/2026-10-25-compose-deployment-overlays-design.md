# Compose deployment overlays design

## Intent

Reduce drift between local and DigitalOcean deployments by defining the common SecureHub service topology once and keeping only environment-specific configuration in overlays. Preserve the current runtime boundaries: one platform API image, independently launched backend workers, isolated scanner images, and separate local and cloud infrastructure behavior.

## Goals

- Maintain one source for services and settings that are genuinely shared by local and production Compose deployments.
- Keep local build configuration, test fixtures, and developer port exposure local-only.
- Keep published image selection, Caddy/TLS, and migration startup production-only.
- Make both supported deployment commands render a complete Compose model that can be reviewed with `docker compose config`.
- Keep the hosted workflow's deploy and rollback behavior working after it uploads the shared manifest.

## Non-goals

- Change application behavior, API contracts, container commands, environment-variable semantics, or internal service ports.
- Remove or rename `SERVICE_NAME` or `PORT`; treat that as a separate cleanup after this deployment refactor.
- Change the cloud provider, topology, scanner isolation, or the one-image-per-backend-runtime approach.
- Introduce a templating system, generate Compose files, or use Compose `include`/`extends` for this two-environment topology.

## Constraints

- The local topology is invoked by POSIX and PowerShell launchers and is referenced directly in developer docs and tests.
- The registry-backed deployment workflow uploads only selected files to `/opt/securehub`; it must upload the shared base and preserve the relative layout expected by Compose.
- The single-Droplet workflow extracts the repository and invokes `scripts/deploy-droplet.sh`.
- Compose paths in merged files resolve relative to the first file in the stack. Merged sequences may append, so overlays must not accidentally retain local-only ports, mounts, or other sequence values in production.
- Preserve uncommitted user work and existing deployment behavior.

## Approaches

1. **Keep complete local and production files.** No Compose merge behavior to reason about, but the service topology continues to be duplicated. This does not meet the selected goal.
2. **One shared base plus local and production overlays.** Common service definitions live in `infrastructure/compose.yml`; `infrastructure/local/compose.yml` and `infrastructure/digitalocean/compose.production.yml` provide only their environment-specific differences. This removes topology duplication and uses standard `docker compose -f base -f overlay` behavior. It requires careful path normalization and updates to every launcher, workflow, validator, and doc that consumes the manifests.
3. **Compose `include` or `extends` fragments.** These can modularize configuration, but add a different composition model without a clear need here. `include` can also change conflict behavior and has its own project-directory semantics; `extends` composes individual service definitions rather than the full deployment model.

**Selected:** Approach 2, as requested. Keep the manifest count to a base and two overlays; do not add more fragments unless a real independent topology emerges.

## Design

- Place the canonical base at `infrastructure/compose.yml`. It owns services, networks, volumes, health checks, common dependency relationships, and common image naming where these are identical across environments.
- Keep `infrastructure/local/compose.yml` as the local overlay. It adds local builds, host-facing development ports, local-only fixture and acceptance services, and any local-only resource limits or settings.
- Keep `infrastructure/digitalocean/compose.production.yml` as the production overlay. It selects image tags through `SECUREHUB_REGISTRY` and `IMAGE_VERSION`, production environment values, migration ordering, and Caddy. The registry workflow supplies the DigitalOcean registry and release SHA; `scripts/deploy-droplet.sh` supplies `securehub-local` and `latest` to match the images it builds on the Droplet. This keeps both paths on one production overlay. Caddy's bind mount and any production file paths are expressed relative to `infrastructure/compose.yml`'s project base.
- Run local Compose as `docker compose -f infrastructure/compose.yml -f infrastructure/local/compose.yml ...`; run production Compose with the same base followed by the DigitalOcean overlay. All commands supply the environment file and interpolation values explicitly as needed.
- Make the deployment workflow upload the base and production overlay under `/opt/securehub/infrastructure/` and Caddy under `/opt/securehub/infrastructure/digitalocean/`, then run Compose from `/opt/securehub` with those two files. Keep the migration directory and env file at their existing deployment locations and preserve their explicit overrides.
- Update the single-Droplet deploy script, static deployment validator, local launchers, tests that assert Compose paths, README and deployment docs. Existing service names and process commands remain unchanged.
- Prefer one source for stable service settings. Where fields differ by deployment, leave them out of the base and set them in overlays. Avoid relying on sequence removal or obscure merge tags to undo a base value.

## Acceptance criteria

- Local and production Compose commands each render the expected service set and preserve their current network membership, dependency ordering, image names, and runtime commands.
- Local-only fixture/acceptance services and host-published development ports do not appear in production's rendered model.
- Production includes Caddy and migrations, uses published images, and contains no local build directives or local fixture services.
- Both registry-backed deploy/rollback and single-Droplet deployment use the composed production model successfully.
- All active docs and scripts reference the new composition commands; no active invocation uses either former standalone manifest as a complete stack.

## Builder decisions

- The implementer may choose exact YAML anchors and interpolation names, provided common service topology has one source and deployment behavior is preserved. The existing `SECUREHUB_REGISTRY` and `IMAGE_VERSION` contract must continue to support both hosted image-pull and Droplet-local build flows.
- The implementer should prefer the smallest set of files and explicit command construction in the existing launchers over adding a new wrapper abstraction.
- `SERVICE_NAME` and `PORT` cleanup is deferred and must not be mixed into this change.
