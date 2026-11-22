# API Specification

## Purpose

Define the resource-oriented REST contract for SecureHub's control plane: the endpoint catalog, minimum roles, gateway authentication with per-service authorization, idempotency keys, and rate-limit behavior.

## Requirements

### Requirement: Resource-oriented REST design
The API is resource-oriented over REST. Authentication happens at the gateway; authorization is re-checked in every backend service using a project role lookup per request.

#### Scenario: Gateway authenticates, service authorizes
- **WHEN** a request reaches the gateway
- **THEN** the gateway authenticates the caller
- **AND** the backend service re-checks authorization using the caller's project role

### Requirement: Idempotent expensive operations
Operations that create expensive jobs accept a client-supplied `Idempotency-Key` header.

#### Scenario: Repeated request with same key and body
- **WHEN** a client repeats a request with the same idempotency key and same body
- **THEN** the server returns the original result
- **AND** no second scan or job is created

#### Scenario: Repeated key with different body
- **WHEN** a client reuses an idempotency key with a different body
- **THEN** the request is rejected with a conflict (409)

### Requirement: Informative rate-limit responses
Rate-limited responses are informative, returning `429` with a `Retry-After` header.

#### Scenario: Rate limit exceeded
- **WHEN** a client exceeds its rate limit or quota
- **THEN** the response is `429` with `Retry-After`

### Requirement: Request validation and payload size limits
Request validation and payload size limits are enforced at the gateway and again in the service.

#### Scenario: Validation failure
- **WHEN** a request fails validation
- **THEN** the response is `400` or `422` with field details

### Requirement: Endpoint catalog and minimum roles
The API exposes a resource-oriented endpoint catalog, each with a minimum role.

#### Scenario: Project creation
- **WHEN** an authenticated user calls `POST /projects`
- **THEN** a project is created and the caller becomes OWNER
- **Minimum role:** authenticated user

#### Scenario: Get project
- **WHEN** a caller with VIEWER or above calls `GET /projects/{project_id}`
- **THEN** the project is returned
- **Minimum role:** VIEWER

#### Scenario: Start a scan
- **WHEN** a caller with EDITOR or above calls `POST /projects/{project_id}/scans`
- **THEN** a SAST or DAST scan is started
- **Minimum role:** EDITOR

#### Scenario: Get scan status
- **WHEN** a caller with VIEWER or above calls `GET /scans/{scan_id}`
- **THEN** scan status and metadata are returned
- **Minimum role:** VIEWER

#### Scenario: Cancel a scan
- **WHEN** a caller with EDITOR or above requests scan cancellation
- **THEN** cancellation is requested
- **Minimum role:** EDITOR

#### Scenario: List findings
- **WHEN** a caller with VIEWER or above lists findings for a scan
- **THEN** findings are returned
- **Minimum role:** VIEWER

#### Scenario: Get a finding
- **WHEN** a caller with VIEWER or above gets a finding
- **THEN** the finding is returned
- **Minimum role:** VIEWER

#### Scenario: AI summary of a scan
- **WHEN** a caller with VIEWER or above requests an AI summary of a completed scan
- **THEN** an AI-generated summary is returned
- **Minimum role:** VIEWER

#### Scenario: AI explanation of a finding
- **WHEN** a caller with VIEWER or above requests an AI explanation of one finding
- **THEN** an AI-generated explanation is returned
- **Minimum role:** VIEWER

### Requirement: AI endpoints labeled and rate-limited
AI responses are labeled as AI-generated and kept separate from authoritative finding data. AI endpoints are subject to AI-specific rate limits.

#### Scenario: AI response labeling
- **WHEN** an AI endpoint returns a response
- **THEN** the response is labeled as AI-generated

### Requirement: Error and rate-limit behavior with request IDs
Error responses carry a request ID that maps to the correlation ID used in logs and traces.

#### Scenario: Unauthenticated request
- **WHEN** a request is unauthenticated
- **THEN** the response is `401`

#### Scenario: Not authorized for project
- **WHEN** an authenticated caller is not authorized for the project
- **THEN** the response is `403` (or `404` where existence should not leak)
