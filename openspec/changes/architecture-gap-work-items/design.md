# Design

## Context

See proposal.md - Why and What Changes. The knowledge graph (502 nodes, 1049 edges, 33 communities) was used to derive the gap between target architecture (`docs/design-docs/architecture-diagrams/05–08`, `docs/observability.md`, `docs/api-specification.md`, `README.md`) and current implementation. This change tracks 9 work items (WI-1 through WI-9) with suggested sequencing across 6 phases. Constraints:
- Each work item lists Evidence (current state) and Work (what to build).
- Work items map to specific files, symbols, and migrations (e.g. `backend/shared/securehub_app.py`, `backend/alembic/versions/0001–0018`, `contracts/scanners/result-v1.schema.json`).
- Sequencing: Phase 1 (WI-1, WI-2), Phase 2 (WI-3, WI-4), Phase 3 (WI-7, WI-8), Phase 4 (WI-6), Phase 5 (WI-5), Phase 6 (WI-9).

## Goals / Non-Goals

**Goals:**
- Enumerate per-target-capability the gap between target and transitional architecture.
- Order work items by dependency (durable state machine → idempotent consumers → auth boundary → observability → decomposition → product scope).
- Tie each gap to specific files, symbols, and migrations for implementation traceability.

**Non-Goals:**
- Implementing the work items directly (this change is the tracking document).
- Changing `docs/` diagrams or the root `README.md` (referenced, not modified).
- Product-scope decisions for WI-9 (gated on identity/GitHub-App decisions).

## Decisions

### Work-item-driven gap tracking
**Decision:** Each WI has a Target (diagram references), Evidence (what exists today), and Work (ordered steps to build).
**Rationale:** Makes the gap actionable and traceable to code.
**Alternative considered:** A flat task list without target/evidence structure. Rejected — loses traceability to architecture diagrams and current code.

### Suggested sequencing in 6 phases
**Decision:** Phase 1 correctness foundation (WI-1, WI-2), Phase 2 decouple consumers (WI-3, WI-4), Phase 3 secure the boundary (WI-7, WI-8), Phase 4 operability (WI-6), Phase 5 decompose (WI-5), Phase 6 product scope (WI-9).
**Rationale:** Durable state machine + outbox is the prerequisite for retries/cancellation/batches; idempotent ingest + domain events make at-least-once safe; AuthN/AuthZ + hardening protect the distributed system; observability is required before production workers; decomposition depends on stable inter-service contracts; WI-9 is an independent track gated on product decisions.
**Alternative considered:** Alphabetical WI order. Rejected — ignores dependencies.

## Risks / Trade-offs

[WI-9 pending product decision] OIDC/GitHub-App scope not yet decided. → Mitigation: WI-9 is Phase 6, independent track; implementation starts only after product decision.

[Decomposition depends on phases 1–3] Service-owned data needs stable inter-service contracts first. → Mitigation: WI-5 is Phase 5, after AuthN/AuthZ and observability.

[Observability before production workers] Distributed workers need metrics/logs/traces. → Mitigation: WI-6 is Phase 4, before WI-5 decomposition.

## Migration Plan

This change is a tracking document; no code migrations are part of it. Implementation of each WI follows its Work steps, traced to the Evidence files. After implementation, the graph should be refreshed with `~/.local/bin/graphify update .` and `docs/README.md`'s implementation status updated.

## Open Questions

None.
