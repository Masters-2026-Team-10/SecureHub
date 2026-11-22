# Frontend cloud hosting and browser–API boundary

Status: decision record for the web client. Checked against the repository on . No backend migration is proposed.

## What exists today

| Concern | Current implementation | Source |
|---|---|---|
| Build | `npm run build` (`vite build`; type checking is the separate `npm run typecheck`) emits static `dist/` (HTML, hashed JS/CSS, one PNG) | `frontend/web/package.json` |
| Runtime | No SSR or Node server. The `web` image is `nginx:1.27.1-alpine` serving `dist/` | `frontend/web/Dockerfile` |
| API calls | One client, `src/api/client.ts`, calls relative `"/api" + path` with `credentials: "include"`, timeouts and `AbortSignal` | `src/api/client.ts` |
| Public config | Build-time provider choice only: Vite inlines `AUTH_PROVIDER`, `COGNITO_USER_POOL_ID`, and `COGNITO_USER_POOL_CLIENT_ID` via `envPrefix`; no API URL is inlined | `vite.config.ts`, `src/auth/cognito.ts` |
| Same-origin proxy (local) | Vite dev server proxies `/api` → `127.0.0.1:8080`; nginx proxies `/api/` → `platform:8000` | `vite.config.ts`, `nginx.conf` |
| SPA fallback | nginx `location / { try_files $uri /index.html; }` | `nginx.conf` |
| Edge (production) | Caddy 2.8.4 terminates HTTPS for `{$DOMAIN}` and reverse-proxies everything to `web:80`; HSTS, `nosniff`, `X-Frame-Options DENY`, `Referrer-Policy no-referrer` | `infrastructure/digitalocean/Caddyfile` |
| Session | `securehub_session` cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` only when `SECUREHUB_ENV=production` | `backend/services/authentication/routes.py`, `auth_service.py:109` |
| Session identity | Platform middleware maps the session cookie or bearer token to the established `x-demo-user` route header | `backend/main.py` |
| CORS | Each domain service allows exactly `PUBLIC_URL` with credentials; the gateway itself has no CORS middleware | `backend/shared/securehub/app_factory.py`, `config.py:61` |
| Logout | `POST /api/v1/auth/logout` revokes the session and deletes the cookie; the client clears `localStorage` keys `user` and `project` | `routes.py`, `src/auth/AuthProvider.tsx` |
| Deployment | `04-deploy-digitalocean.yml` builds/pushes images, Trivy-scans, applies Terraform, deploys Compose to one Droplet and smoke-tests `PUBLIC_URL` | `.github/workflows/04-deploy-digitalocean.yml` |

## Options

### A. Same-origin `/api` behind an edge proxy (recommended)

The browser loads `https://securehub.example/` and calls `https://securehub.example/api/...`. The edge (Caddy today; a CDN with an origin rule later) routes `/api/*` to the gateway and everything else to static files.

- Matches the code: the client already uses relative `/api`, so no build-time API URL is needed and the same bundle works in every environment.
- Cookies stay first-party, so `SameSite=Lax` and `HttpOnly` work without third-party-cookie exceptions.
- CORS is not exercised for browser traffic, so the gateway's missing CORS middleware is irrelevant.
- A CDN in front must not cache `/api/*`, must forward cookies and `X-Correlation-ID`, and must pass `Set-Cookie` through.

### B. Central public API origin (`https://api.securehub.example`)

The SPA is on a CDN origin and calls a separate API host.

- Requires a public config value (for example `VITE_API_BASE_URL`, or a fetched `/config.json` so one bundle serves all environments), a change to `client.ts`, exact-origin CORS with `Access-Control-Allow-Credentials: true` at the gateway, and preflight handling.
- The cookie becomes cross-site unless both hosts share a registrable domain. Same-site subdomains still work with `SameSite=Lax`; truly cross-site would need `SameSite=None; Secure` plus CSRF protection, which SecureHub does not have.
- More moving parts and no current benefit, because there is one API surface.

**Decision:** keep option A. Revisit B only if the API must be shared by non-browser clients on a different host, and do the CSRF work first.

## Requirements for any static host or CDN

1. **Deep links:** every non-file path (for example `/projects/<id>/views/findings?scan=…&finding=…`) must return `index.html` with status 200. On a CDN this is a rewrite rule, not a 404 page; `/api/*` must be excluded from the rewrite.
2. **Caching:** `assets/*` are content-hashed and can be `Cache-Control: public, max-age=31536000, immutable`; `index.html` must be `no-cache` so new deployments load.
3. **HTTPS only:** keep HSTS; set `SECUREHUB_ENV=production` so the session cookie gets `Secure`.
4. **Public configuration only:** anything in the bundle is readable by any visitor. Provider keys, scanner credentials, Telegram tokens and database settings stay in backend environment variables (`.env.cloud` via the `ENV_CLOUD` secret).
5. **No direct browser access** to databases, scanners or AI providers. The browser talks only to the gateway, and backend authorization stays authoritative; the UI may hide actions by role, but must still handle 403.
6. **Logout:** call the logout endpoint first, then clear local UI state even if the request fails, and route to sign-in. Do not keep any token in browser storage.

## Gaps (separate work, not done here)

| Gap | Risk | Suggested owner/work item |
|---|---|---|
| Login JSON returns the raw session `token` although it is also set as an `HttpOnly` cookie; README says tokens are not exposed | Any script or log that captures the response gets a bearer credential | Backend: drop `token` from the body (frontend does not read it) |
| No CSRF defence beyond `SameSite=Lax` | Lax blocks most cross-site POSTs but not same-site subdomain attacks; required before option B | WI-7 in `openspec/changes/architecture-gap-work-items/` (was `docs/exec-plans/architecture-gap-work-items.md`) |
| No `Content-Security-Policy` header in nginx or Caddy | Weaker mitigation for injected scanner/AI content | Add a CSP compatible with Vite output (`script-src 'self'`; no inline scripts are emitted) |
| nginx container sets no cache headers for `index.html` vs `assets/` | Stale shells after deploy behind a CDN | Add `location /assets/` immutable caching and `no-cache` for `index.html` |
| Gateway has no CORS middleware | Only matters for option B | Defer |
| `Secure` cookie depends on `SECUREHUB_ENV=production` being set | Cookie sent over HTTP if misconfigured | Validate in `scripts/validate-deployment.sh` |
| No scan cancellation endpoint | UI must not show a working cancel action | Backend scope |
| Vitest 3 toolchain (`tinypool` critical, `@vitest/mocker` moderate) | Dev-only; not present in `dist/` | Separate upgrade to Vitest 5; not part of the redesign |
