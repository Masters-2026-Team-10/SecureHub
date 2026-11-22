# Proposal

## Why

The unified platform API currently accepts requests without a general rate limit, and browser requests authenticated by the session cookie have no CSRF proof. This leaves the public API vulnerable to excessive request volume and cross-site actions, while existing AI quota responses also fail to meet the documented `Retry-After` contract.

## What Changes

- Add configurable, process-local rate limiting at the unified platform API boundary for broad API usage, with caller-based keys and informative `429` responses including `Retry-After`.
- Add CSRF protection for unsafe requests authenticated by the session cookie and update the browser API client to send the required proof.
- Ensure AI budget-limit `429` responses include a meaningful `Retry-After` value consistent with the API contract.
- Preserve bearer-token support for non-browser clients and the current single-instance deployment model.

## Capabilities

### New Capabilities

- `api-rate-limiting`: Configurable broad API rate limiting and consistent rate-limit response behavior.
- `cookie-csrf-protection`: CSRF proof requirements for cookie-authenticated unsafe requests.

### Modified Capabilities

None.

## Impact

- API boundary middleware and unified application configuration under `backend/app/`.
- AI quota error responses under `backend/domains/ai_analysis/`.
- Browser request handling in `frontend/web/src/api/client.ts`.
- Focused backend and frontend tests, plus the API behavior documented in `docs/design-docs/api-specification.md`.
- No new infrastructure dependency; counters remain process-local for the current single-instance deployment.
