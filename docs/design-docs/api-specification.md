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
| POST | `/projects` | Create a project | Authenticated user (becomes OWNER) |
| GET | `/projects/{project_id}` | Get project | VIEWER |
| POST | `/projects/{project_id}/scans` | Start a scan (SAST or DAST) | EDITOR |
| GET | `/scans/{scan_id}` | Get scan status and metadata | VIEWER |
| POST | `/api/v1/projects/{project_id}/scans/{scan_id}/cancel` | Request cancellation | EDITOR |
| GET | `/api/v1/projects/{project_id}/scans/{scan_id}/attempts` | Read attempt status and report digest/size (never raw report content) | VIEWER |
| GET | `/scans/{scan_id}/findings` | List findings for a scan | VIEWER |
| GET | `/findings/{finding_id}` | Get a finding | VIEWER |
| POST | `/scans/{scan_id}/ai-summary` | AI summary of a completed scan | EDITOR |
| POST | `/findings/{finding_id}/ai-summary` | AI explanation of one finding | EDITOR |
| POST | `/api/v1/projects/{project_id}/ai/chat` | Ask about the project's findings; answers only, no actions | VIEWER |

The full role matrix is in the [screen and action to API map](frontend/screen-action-api-map.md#permission-reminder-code-not-readme).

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

All responses carry a request ID that maps to the correlation ID used in logs and traces
