# Platform API Specification

## Purpose

Define the unified control-plane API that composes all SecureHub domain routes (authentication, projects, scans, findings, AI, notifications, Telegram) into one FastAPI application and one deployable image, while scanner workers, outbox relay, lease recovery, scan-event consumer, and findings consumer remain separate processes.

## ADDED Requirements

### Requirement: One unified platform API application
The platform API is a single FastAPI application that composes all domain route registrars into one deployable image.

#### Scenario: Domain routes are registered once
- **WHEN** the platform API starts
- **THEN** authentication, projects, scans, findings, AI, notifications, and Telegram routes are each registered exactly once
- **AND** no two domains register the same path without ownership disambiguation

#### Scenario: Health, readiness, and contract-status endpoints
- **WHEN** the platform API serves requests
- **THEN** it exposes health, readiness, and contract-status endpoints

### Requirement: Worker processes are separate from the API
The platform API must not start outbox relay, recovery, scan-event, or findings-consumer loops; each worker role runs as a separate Compose process reusing the platform image.

#### Scenario: API startup does not start worker loops
- **WHEN** the platform API application is imported or started
- **THEN** no outbox relay, recovery, event-consumer, findings-ingest, or Telegram polling loop starts
- **AND** each worker role is launched by its own Compose command

#### Scenario: Worker commands reuse the platform image
- **WHEN** a backend worker container starts
- **THEN** it runs `python -m backend.workers.<role>` from the same platform image as the API
- **AND** scanner workers remain separate images under `services/scanners/`

### Requirement: API contracts are preserved
The unified service preserves all existing public API paths, request/response schemas, authorization checks, and environment variable names.

#### Scenario: Public routes unchanged
- **WHEN** a client calls an existing API endpoint
- **THEN** the path, method, request schema, response schema, and minimum role are unchanged

#### Scenario: Environment variable names unchanged
- **WHEN** the platform API or a worker starts
- **THEN** `SERVICE_NAME`, `DATABASE_URL`, `RABBITMQ_URL`, `INTERNAL_TOKEN`, and other env vars keep their existing names and semantics
- **AND** no service-specific override breaks another domain
