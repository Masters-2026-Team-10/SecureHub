# Design

## Context

The unified FastAPI application composes all domain routes and currently installs session-identity middleware. The browser client centralizes requests in `frontend/web/src/api/client.ts` and sends credentials. AI usage is counted against the current calendar month. Production routes browser traffic through Caddy and Nginx before the single platform API container.

See `proposal.md` for motivation and the capability specs for required behavior.

## Goals / Non-Goals

**Goals:**
- Keep request controls at the unified API boundary so all composed domains use one policy.
- Keep rate-limit state local to the current API process and make limits configurable without adding infrastructure.
- Give the browser a session-bound CSRF token without exposing the HttpOnly session credential.

**Non-Goals:**
- Shared limits across multiple API processes or instances.
- Endpoint-specific tiers, Redis, a new gateway, or changing the domain authorization model.
- Replacing the current bearer-token authentication flow.

## Decisions

### Rate-limit placement and accounting

Add an ASGI middleware in `backend/app/middleware.py` and register it in `backend/app/application.py`. Apply one broad bucket to API requests. Keep a bounded in-memory fixed-window counter map on the app instance; use a configurable request allowance and interval, defaulting to 120 requests per 60 seconds. Use the session credential as the authenticated caller key and a trusted client address for anonymous requests. Hash credential-derived keys before storing them. Do not use arbitrary forwarded headers: accept client addresses only through the configured reverse-proxy chain. Return the standard JSON `detail` error with `429` and a `Retry-After` value in seconds.

A fixed window is simple, bounded, and adequate for the current single-process deployment. A token bucket or Redis-backed store would add complexity and is not needed for the issue's deployment scope. Process restarts reset counters, and separate worker processes would not share them.

### CSRF token lifecycle

Add an authenticated safe endpoint in the authentication domain that returns a CSRF token derived with HMAC-SHA256 from the high-entropy session credential and a versioned fixed context string. This avoids database state and an additional server secret while binding proof to the existing session. The browser client obtains the token after login and session restoration, retains it in memory, and sends it in a dedicated header on unsafe cookie-authenticated requests. Middleware validates the header against the token derived from the session cookie before allowing the request to continue. Clear the in-memory token on logout. Requests authenticated with an explicit bearer token do not require cookie CSRF proof.

A synchronizer token stored in PostgreSQL was considered but would require schema and session lifecycle changes. A readable double-submit cookie is simpler but is more vulnerable to cookie injection; the session-derived token avoids storing a second credential in a browser cookie.

### AI budget `Retry-After`

For AI budget rejections, calculate the number of seconds until the next calendar-month boundary used by the existing usage query, rounding up to at least one second. Attach it through the standard HTTP exception headers at each AI budget rejection point so API consumers receive the same retry contract as general rate limits.

### Configuration

Extend platform settings with positive integer limit and interval values, with defaults of 120 and 60 seconds. Reject invalid values during settings construction so a typo cannot silently disable protection. These settings can be tuned later without changing the API contract.

## Risks / Trade-offs

- [Counters reset on restart and are not shared by multiple processes] -> Keep the single-process deployment assumption explicit; move to shared storage if the API is scaled horizontally.
- [Incorrect forwarded-address trust can group callers together or allow address spoofing] -> Use only the known proxy chain and cover address extraction with focused middleware tests.
- [A single broad limit may affect legitimate bursts or trusted callbacks] -> Make limit and interval configurable and return a precise retry time; tune defaults from deployment traffic.
- [Browser flows fail if they make an unsafe request before obtaining a CSRF token] -> Acquire the token during login and session restoration, and clear it when the session ends.
- [Monthly budget rollover is sensitive to timezone and boundary rounding] -> Compute against the same calendar boundary as the database usage query and round `Retry-After` upward.

## Migration Plan

No database migration or infrastructure service is required. Deploy the API and browser bundle together so the middleware and client proof header are compatible. Rollback by reverting the API and browser release together; no persistent state needs cleanup. If operators need to tune the default limit, set the new environment values before restart.
