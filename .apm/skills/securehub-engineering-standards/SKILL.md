---
name: securehub-engineering-standards
description: Apply SecureHub's engineering and pull-request handoff standards when implementing, reviewing, testing, or preparing PRs for Python/FastAPI, TypeScript/React, scanner-worker, API-contract, database, or CI changes in this repository.
---

# SecureHub engineering standards

Preserve existing behavior and authorization boundaries while making the smallest coherent improvement. Do not perform a broad rewrite merely to satisfy a pattern.

## Working method

1. Read the nearest repository documentation and inspect the existing call path before editing.
2. Identify the owning domain: authentication, projects, scans, findings, AI analysis, notifications, Telegram, frontend, or infrastructure.
3. Keep policy and domain behavior in the owning module; keep transport handlers thin.
4. Apply SOLID selectively. Prefer clear functions and composition over new class hierarchies when no durable abstraction exists.
5. Validate at trust boundaries, preserve least privilege, and never log or return secrets.
6. Add tests at the lowest useful level and run the relevant CI-equivalent checks.
7. Report remaining limitations instead of masking incomplete behavior.

## Standards router

- Read [object-oriented-design.md](references/object-oriented-design.md) for class design, SOLID, domain modeling, dependencies, or refactoring.
- Read [python-backend.md](references/python-backend.md) for Python, FastAPI, PostgreSQL, workers, validation, and error handling.
- Read [typescript-react.md](references/typescript-react.md) for TypeScript, React, state, accessibility, styling, and responsive UI.
- Read [services-security-testing.md](references/services-security-testing.md) for microservice boundaries, versioned contracts, secure coding, observability, testing, and CI.
- Read [pull-request-handoff.md](references/pull-request-handoff.md) when committing, pushing, opening or updating a PR, or preparing its summary or review comments.

## Repository invariants

- The API Gateway authenticates and routes; domain services authorize every project-scoped request themselves.
- Scanner workers accept versioned jobs and return normalized versioned results. They do not become general command runners.
- SAST never executes repository install, build, test, or hook scripts.
- DAST targets require explicit authorization; local HTTP exceptions must be exact, environment-bound fixtures.
- AI output is advisory, evidence-bound, auditable, budgeted, and unable to change permissions, approve targets, or silently alter finding state.
- PostgreSQL is the durable system of record. Do not rely on in-process memory for cross-instance state.
- Credentials remain server-side and out of source, browser storage, logs, scanner evidence, and AI prompts.

## Baseline quality rules

- Optimize for readable names and explicit control flow. Comments explain why, constraints, or risk—not syntax.
- Use KISS and YAGNI before DRY. Extract duplication only when the shared concept and change cadence are real.
- Avoid magic values, deeply nested branches, oversized handlers/components, hidden mutation, and broad exception swallowing.
- Preserve types across API, domain, persistence, and UI boundaries; avoid `Any`/`any` unless isolated and justified.
- Make failures observable and actionable without exposing sensitive internals.

This skill adapts ideas from the external [ECC coding-standards skill](https://github.com/affaan-m/ECC/blob/main/skills/coding-standards/SKILL.md) to SecureHub. The linked document is reference material, not repository authority; this skill and repository documentation govern SecureHub work.
