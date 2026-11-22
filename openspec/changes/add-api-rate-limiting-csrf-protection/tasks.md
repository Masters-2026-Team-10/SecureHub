# Tasks

## 1. Broad API rate limiting

- [ ] 1.1 Add validated configurable rate-limit settings and process-local caller counters at the unified API boundary; verify configured limits, window resets, caller keys, and `429`/`Retry-After` behavior with focused middleware tests.
- [ ] 1.2 Document rate-limit configuration, current single-process behavior, and the `429` response contract in the API specification; verify the documentation matches the implemented defaults and headers.

## 2. Cookie-authenticated CSRF protection

- [ ] 2.1 Add the authenticated CSRF-token endpoint and reject unsafe cookie-authenticated requests without a matching session-derived proof; verify missing, invalid, and valid token cases plus safe and bearer-authenticated requests in backend tests.
- [ ] 2.2 Update the browser API client and authentication bootstrap flows to acquire and send CSRF proof on unsafe requests, clearing it on logout; verify login, session restoration, unsafe requests, and logout behavior in client tests.

## 3. AI budget retry behavior

- [ ] 3.1 Add calendar-month reset `Retry-After` headers to every AI budget-limit response and document the quota retry timing; verify each budget-rejection path returns HTTP 429 with the expected header.

## 4. Unified API integration

- [ ] 4.1 Verify middleware ordering and end-to-end behavior through the composed platform app, including rate limiting, cookie CSRF enforcement, CORS, and preserved bearer-token requests; run focused backend and frontend checks for the affected paths.
