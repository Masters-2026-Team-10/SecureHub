# Spec Delta

## Purpose

Protects users whose browser session is carried automatically in a cookie from cross-site requests that could change SecureHub state, while keeping explicit bearer-token clients compatible.

## ADDED Requirements

### Requirement: Cookie-authenticated unsafe requests require CSRF proof
The platform SHALL require valid CSRF proof on unsafe requests authenticated by the SecureHub session cookie and SHALL reject requests with missing or invalid proof.

#### Scenario: Browser submits an unsafe request with valid proof
- **WHEN** a browser sends an unsafe API request authenticated by the session cookie and includes valid CSRF proof
- **THEN** the platform continues normal authentication and authorization processing

#### Scenario: Browser omits or supplies invalid CSRF proof
- **WHEN** an unsafe API request is authenticated by the session cookie and its CSRF proof is missing or invalid
- **THEN** the platform rejects the request with HTTP 403 before performing the requested action

#### Scenario: Safe request uses the session cookie
- **WHEN** a safe API request is authenticated by the session cookie
- **THEN** the platform does not require CSRF proof

### Requirement: Browser API requests provide CSRF proof
The SecureHub browser API client SHALL provide CSRF proof for unsafe requests that use the session cookie.

#### Scenario: Browser client sends an unsafe request
- **WHEN** the browser API client sends an unsafe API request with session credentials
- **THEN** it includes the CSRF proof in the designated request header

### Requirement: Bearer-token clients remain compatible
The platform SHALL continue to accept valid bearer-token requests without requiring cookie-based CSRF proof when authentication is performed using the bearer token.

#### Scenario: Non-browser client authenticates with bearer token
- **WHEN** a non-browser client sends an unsafe API request authenticated by a valid bearer token
- **THEN** the platform processes it without requiring cookie-based CSRF proof
