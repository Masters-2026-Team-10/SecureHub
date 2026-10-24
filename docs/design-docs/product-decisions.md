# Product decisions

Decisions about what SecureHub does and does not include. Agent skills in `.apm/skills/` describe how to build things; this file records what was decided and why. Add new entries at the top.

## 2026-10-24: PR #20 review rework

Source: [PR #20](https://github.com/Masters-2026-Team-10/SecureHub/pull/20), review by comatrix-1.

- **AI is provider-neutral.** The ai-analysis service talks to any OpenAI-compatible endpoint, configured by `AI_BASE_URL`, `AI_MODEL` and an optional server-side `AI_API_KEY`. Local development defaults to a model server on the host (`http://host.docker.internal:11434/v1`); production points at a hosted provider. There is no provider picker, and the UI shows only the model that produced an advisory.
- **AI availability is not stored in the frontend.** AI actions call the API; when the AI endpoint cannot be reached the API returns 503 `AI unavailable: <reason>` and the page shows it as a toast. `GET /api/v1/projects/{id}/ai-status` stays for API clients and acceptance tests.
- **Removed pages:** AI Assistant, Policies and Integrations. AI guardrails are configured in `.env` only.
- **Service health is an operator API, not an app feature.** `GET /api/v1/platform/service-health` is limited to platform admins (`PLATFORM_ADMIN_EMAILS`) and has no UI. It reports the gateway, backend services, PostgreSQL, RabbitMQ and Redis (optional), without internal URLs.
- **Object storage (MinIO / S3) is not part of the application for now.** It stays in the optional `future-infrastructure` profile and is not reported anywhere.
- **Microsoft OIDC is not offered.** Sign-in is email and password (AWS Cognito planned).
- **Action results are toasts.** Saved, created, queued and failed messages appear in one fixed region and dismiss after 60 seconds. Field validation, sign-in errors, page-load errors and the one-time invite password stay inline.
- **Overview has no Coverage limitations card**, and **Scans has one way to edit a configuration** (the row's Edit action), frequency included.
