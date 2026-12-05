# API Specification

## 1. Design Principles

- Resource-oriented REST.
- Authentication at the gateway; **authorization re-checked in every backend service** (project role lookup per request).
- Expensive operations are idempotent via a client-supplied key.
- Rate-limited responses are informative (`429` with `Retry-After`).
- Request validation and payload size limits at the gateway and again in the service.

## 2. Endpoint Catalog

| Method | Path | Purpose | Min. role |
| --- | --- | --- | --- |
| GET | `/api/v1/auth/csrf-token` | Get the current session's CSRF proof | Authenticated user |
| POST | `/projects` | Create a project | Authenticated user (becomes OWNER) |
| GET | `/projects/{project_id}` | Get project | VIEWER |
| POST | `/projects/{project_id}/scans` | Start a scan (SAST or DAST) | EDITOR |
| GET | `/scans/{scan_id}` | Get scan status and metadata | VIEWER |
| POST | `/api/v1/projects/{project_id}/scans/{scan_id}/cancel` | Request cancellation | EDITOR |
| GET | `/api/v1/projects/{project_id}/scans/{scan_id}/attempts` | Read attempt status and report digest/size (never raw report content) | VIEWER |
| GET | `/scans/{scan_id}/findings` | List findings for a scan | VIEWER |
| GET | `/findings/{finding_id}` | Get a finding | VIEWER |
| POST | `/scans/{scan_id}/ai-summary` | AI summary of a completed scan | VIEWER |
| POST | `/findings/{finding_id}/ai-summary` | AI explanation of one finding | VIEWER |

Role mapping is a proposed baseline; confirm against the OWNER / EDITOR / VIEWER definitions.

## 3. Idempotency

Operations that create expensive jobs accept an `Idempotency-Key` header.

```text
POST /projects/{id}/scans
Idempotency-Key: abc123
```

- The server persists the key and canonical request hash with the resulting scan.
- A repeated request with the same key and same body returns the original result and creates no second scan.
- A repeated key with a different body is rejected (conflict).

## 4. Cancellation Semantics

`POST /api/v1/projects/{project_id}/scans/{scan_id}/cancel` requires EDITOR or OWNER membership. A queued or retry-wait scan moves directly to `CANCELLED`. A running scan moves to `CANCELLATION_REQUESTED`; the worker observes that flag through lease heartbeats, stops its scanner process, and submits the attempt result. The recovery role finalizes `CANCELLED` if the lease expires first. Repeated requests are idempotent; terminal scans return their existing status.

Raw scanner JSON is internal evidence. It is stored in `scan_attempt_results.raw_report_json` with its SHA-256 digest and byte size. The public API exposes attempt metadata only and does not return raw report contents.

## 5. AI Endpoints

- Responses are labeled as AI-generated and kept separate from authoritative finding data.
- Synchronous at MVP; may later return an accepted-job response when moved to an AI queue.
- Subject to AI-specific rate limits (see Limits & Quotas Policy).

## 6. Error and Rate-Limit Behavior

| Condition | Response |
| --- | --- |
| Unauthenticated | 401 |
| Authenticated but not authorized for the project | 403 (or 404 where existence should not leak) |
| Validation failure | 400 / 422 with field details |
| Rate limit or quota exceeded | 429 with `Retry-After` |
| Idempotency conflict | 409 |

All responses carry a request ID that maps to the correlation ID used in logs and traces.

### Broad API rate limit

The unified platform applies one fixed-window limit to `/api/` requests. The defaults are:

| Setting | Default | Meaning |
| --- | --- | --- |
| `API_RATE_LIMIT_REQUESTS` | `120` | Requests allowed per caller in each window |
| `API_RATE_LIMIT_WINDOW_SECONDS` | `60` | Fixed-window duration in seconds |
| `TRUSTED_PROXY_IPS` | empty | Comma-separated immediate proxy IP addresses allowed to supply `X-Forwarded-For` |

Both rate-limit values must be positive integers; invalid values fail startup with a configuration error. Authenticated callers are keyed by a SHA-256 hash of the session credential. Anonymous callers are keyed by the ASGI client address. Forwarded addresses are ignored unless the immediate peer is listed in `TRUSTED_PROXY_IPS`; for a trusted chain, the first untrusted address from the right side of `X-Forwarded-For` is used.

Counters are bounded and process-local. They reset on process restart and are not shared between worker processes or API instances. The current deployment therefore assumes one API process; horizontal scaling requires a shared rate-limit store.

An excess request receives HTTP 429, the standard JSON error shape, and an integer `Retry-After` header containing the seconds remaining in the caller's current window (rounded up, at least one second):

```json
{"detail":"Rate limit exceeded; retry later."}
```

```text
HTTP/1.1 429 Too Many Requests
Retry-After: 42
Content-Type: application/json
```

AI monthly-budget rejections use the same status and header contract. Usage resets at 00:00:00 UTC on the first day of each calendar month; `Retry-After` is the number of seconds until that boundary, rounded up and never less than one second.

## 7. Cookie CSRF Protection

Unsafe API requests (`POST`, `PUT`, `PATCH`, `DELETE`, and other non-safe methods) carrying the `securehub_session` cookie require an `X-CSRF-Token` header. Missing or invalid proof receives HTTP 403 with `{"detail":"CSRF validation failed."}` before the requested action runs. `GET`, `HEAD`, `OPTIONS`, and `TRACE` do not require proof.

The authenticated `GET /api/v1/auth/csrf-token` endpoint returns `{"csrfToken":"..."}` with `Cache-Control: no-store`. The proof is derived from the current session credential with a versioned HMAC-SHA256 construction. The browser retains it only in memory and sends it on unsafe requests. Login and Cognito session-creation endpoints may replace an expired cookie without proof; logout and all later cookie-authenticated mutations require it.

Explicit bearer-token requests without a SecureHub session cookie do not require CSRF proof. When both credentials are present, cookie authentication takes precedence and proof is required.
