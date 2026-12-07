# Spec Delta

## Purpose

Defines broad request-rate protection for SecureHub's unified API, including configurable limits and a consistent response contract clients can use to decide when to retry.

## ADDED Requirements

### Requirement: Broad API requests are rate limited
The platform SHALL enforce a configurable request limit across API requests using process-local counters, keyed by authenticated session credential when present and by client IP otherwise.

#### Scenario: Caller stays within the configured limit
- **WHEN** a caller sends API requests below the configured limit during the configured interval
- **THEN** the platform processes each request normally

#### Scenario: Caller exceeds the configured limit
- **WHEN** a caller sends more API requests than the configured limit during the configured interval
- **THEN** the platform rejects the excess request with HTTP 429 and a `Retry-After` header indicating when the caller may retry

#### Scenario: Rate-limit configuration is supplied
- **WHEN** the platform starts with valid rate-limit limit and interval settings
- **THEN** those settings determine the request allowance and counter reset interval

#### Scenario: Rate-limit configuration is invalid
- **WHEN** a configured limit or interval is not a valid positive value
- **THEN** platform startup fails with an actionable configuration error

#### Scenario: API process restarts
- **WHEN** the platform process restarts
- **THEN** process-local rate-limit counters are reset

### Requirement: AI budget limits follow the rate-limit response contract
The platform SHALL include a meaningful `Retry-After` header when rejecting an AI request because its monthly budget is exhausted or insufficient.

#### Scenario: AI request exceeds its monthly budget
- **WHEN** an AI request is rejected because it would exceed the project's monthly token budget
- **THEN** the response is HTTP 429 and includes a `Retry-After` value representing the remaining time until the budget period resets
