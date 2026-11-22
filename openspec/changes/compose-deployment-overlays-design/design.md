# Design

## Context

See proposal.md - Why and What Changes. Current state: `infrastructure/local/compose.yml` and `infrastructure/digitalocean/compose.production.yml` are complete standalone manifests that duplicate the service topology. The hosted workflow uploads selected files to `/opt/securehub`; the single-Droplet workflow extracts the repo and runs `scripts/deploy-droplet.sh`. Constraints:
- Local topology is invoked by POSIX and PowerShell launchers, referenced in developer docs and tests.
- Registry-backed workflow uploads only selected files to `/opt/securehub`; must upload shared base and preserve relative Compose layout.
- Compose paths in merged files resolve relative to the first file in the stack; overlays must not retain local-only ports/mounts in production.
- Preserve uncommitted user work and existing deployment behavior.
- Non-goals: no templating system, no Compose `include`/`extends`, no change to `SERVICE_NAME`/`PORT`, no cloud provider or topology change.

## Goals / Non-Goals

**Goals:**
- Canonical base at `infrastructure/compose.yml`: services, networks, volumes, health checks, common dependency relationships, common image naming.
- Local overlay `infrastructure/local/compose.yml`: local builds, dev ports, local-only fixtures/acceptance services.
- Production overlay `infrastructure/digitalocean/compose.production.yml`: published images via `SECUREHUB_REGISTRY`/`IMAGE_VERSION`, Caddy/TLS, migration ordering, production env values.
- `docker compose -f infrastructure/compose.yml -f infrastructure/local/compose.yml` for local; same base + production overlay for production.
- Deployment workflow uploads base + production overlay under `/opt/securehub/infrastructure/`; runs Compose from `/opt/securehub`.
- Single-Droplet deploy script updated; local launchers, validators, tests, README, deployment docs reference new composition commands.

**Non-Goals:**
- Changing application behavior, API contracts, container commands, env-var semantics, or internal service ports.
- Removing or renaming `SERVICE_NAME`/`PORT` (deferred cleanup).
- Changing cloud provider, topology, scanner isolation, or one-image-per-backend-runtime.
- Templating, code generation, or Compose `include`/`extends`.

## Decisions

### Approach 2: shared base + two overlays
**Decision:** One `infrastructure/compose.yml` base plus `infrastructure/local/compose.yml` and `infrastructure/digitalocean/compose.production.yml` overlays, composed with `docker compose -f base -f overlay`.
**Rationale:** Standard Compose behavior, minimal new abstraction, keeps topology in one source.
**Alternative considered:** Complete local and production files (Approach 1). Rejected — duplicates topology, doesn't meet the goal.
**Alternative considered:** Compose `include` or `extends` (Approach 3). Rejected — adds a different composition model without clear need; `include` changes project-directory semantics.

### Base owns stable settings; overlays own differences
**Decision:** Fields identical across environments live in the base; differing fields live only in overlays. Avoid relying on sequence removal or merge tags to undo a base value.
**Rationale:** Prevents local-only ports/mounts leaking into production via merged sequences.
**Alternative considered:** Putting everything in the base and removing in overlays. Rejected — fragile, relies on obscure merge semantics.

### Caddy bind mount relative to base project directory
**Decision:** Production Caddy bind mount and file paths expressed relative to `infrastructure/compose.yml`'s project base.
**Rationale:** Works when Compose runs from `/opt/securehub` with base + overlay.

## Risks / Trade-offs

[Local-only values leaking to production] Overlays append sequences; a local port or mount could survive merge. → Mitigation: do not put local-only values in the base; render both stacks with `docker compose config` and diff.

[Path resolution relative to first file] Compose paths resolve relative to the first `-f` file. → Mitigation: base is always first; overlay paths are relative to base project directory.

[Workflow upload layout] Registry workflow must upload base + overlay preserving relative layout. → Mitigation: upload both under `/opt/securehub/infrastructure/`; run Compose from `/opt/securehub`.

## Migration Plan

1. Extract common service definitions into `infrastructure/compose.yml` (base).
2. Reduce `infrastructure/local/compose.yml` to local-only additions (builds, dev ports, fixtures).
3. Reduce `infrastructure/digitalocean/compose.production.yml` to production-only values (images, Caddy, migrations, env).
4. Update deployment workflow to upload base + production overlay under `/opt/securehub/infrastructure/`.
5. Update `scripts/deploy-droplet.sh`, static deployment validator, local launchers (POSIX + PowerShell), tests asserting Compose paths, README, deployment docs.
6. Validate: `docker compose config` for both stacks renders expected service set, network membership, dependency ordering, image names, runtime commands; local fixture/dev ports absent from production; production includes Caddy and migrations with no local build directives.

## Open Questions

None.
