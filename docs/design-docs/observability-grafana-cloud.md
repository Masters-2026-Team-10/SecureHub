# Observability with Grafana Cloud

SecureHub sends traces, metrics and logs from the browser, the platform API, the backend workers and the scanner workers to one OpenTelemetry Collector. The collector forwards them to the team's **Grafana Cloud Free** stack. Dashboards and alert rules are JSON in this repository and are applied by a GitHub Action. The reasons for this design, including why it uses Grafana Cloud rather than a self-hosted stack, are in [`openspec/changes/observability-baseline/design.md`](../../openspec/changes/observability-baseline/design.md).

```
browser ──/otlp (same origin, nginx)──┐
platform API, workers, scanners ──────┼─ OTLP/HTTP ─► otel-collector ─ HTTPS ─► Grafana Cloud
RabbitMQ, host metrics ───────────────┘                (redacts, samples)       (metrics, logs, traces)
```

**Production export is off by default.** To turn it on, set the repository variable `OBSERVABILITY_EXPORT_ENABLED=true` (Settings → Secrets and variables → Actions → Variables) and redeploy. Until then, the Droplet's collector only summarizes telemetry in its own log, and the deployed web app does not load browser tracing. Dashboards and alerts are still applied by workflow 07.

## The team stack

| Item | Value |
| --- | --- |
| Grafana | https://hopefulchair3342.grafana.net (default stack, region Singapore `prod-ap-southeast-1`) |
| OTLP endpoint | `https://otlp-gateway-prod-ap-southeast-1.grafana.net/otlp` |
| Instance ID | `1935954` |

The endpoint and instance ID are identifiers, not credentials. They are committed in `.env.example` and used as Compose defaults. **Only tokens are secret.**

## One-time setup (one team member)

1. **Account.** Sign up at grafana.com and choose the **Free** plan; no card is needed. Sign-up creates one stack automatically, and the Free plan allows only one, so "Add Stack" stays disabled. Use the default stack as it is. A new account starts with a 14-day trial of unlimited usage, then falls back to the Free limits on its own.
2. **Write token for the collector.** In grafana.com → your stack → **Details**, open the **OpenTelemetry** tile.
   1. Create an access policy, `securehub-otlp-writer`, limited to this stack, with only these scopes: `metrics:write`, `logs:write`, `traces:write`.
   2. Add a token named `droplet-production` and store it as the GitHub secret **`GRAFANA_CLOUD_OTLP_TOKEN`**.
   3. Don't use the auto-generated policy that the tile offers; it also has alerting and rules scopes.
   4. Ignore the separate Prometheus, Loki, Tempo, Graphite and Alloy pages: the OTLP gateway feeds all three backends.
3. **Service account for dashboards and alerts.** In the stack, go to **Administration → Users and access → Service accounts**.
   1. Create `securehub-provisioner` with the **Editor** role.
   2. Add a token and store it as the GitHub secret **`GRAFANA_SA_TOKEN`**.
4. **Teammates (optional).** Invite them under grafana.com → Org settings → Members, as Viewer or Editor.

## Where each value goes

| Name | Secret | Where | Used by |
| --- | --- | --- | --- |
| `GRAFANA_CLOUD_OTLP_TOKEN` | yes | GitHub secret; your local `.env` | the collector (basic-auth password) |
| `GRAFANA_SA_TOKEN` | yes | GitHub secret | workflow 07 (dashboards and alerts) |
| `GRAFANA_CLOUD_OTLP_ENDPOINT`, `GRAFANA_CLOUD_INSTANCE_ID` | no | `.env.example`, Compose defaults | the collector |
| `OTEL_DEPLOYMENT_ENVIRONMENT` | no | `.env` (`local-<name>`); production sets `production` | separates environments in Grafana |
| `VITE_OTEL_ENABLED`, `VITE_OTEL_SAMPLE_RATE` | no | `.env` / web build args; production deploy sets `true` / `1` | browser tracing |

- **Production:** workflow `05-deploy-single-droplet.yml` writes `GRAFANA_CLOUD_OTLP_TOKEN` into `.env.cloud`. For the registry path (`04-deploy-digitalocean.yml`), add the same line to the `ENV_CLOUD` secret.
- **Local development:** create your own token named `local-<name>` under the same access policy, so it can be revoked alone. Put it in `.env` with `OTEL_DEPLOYMENT_ENVIRONMENT=local-<name>`, then run `./scripts/local_setup/securehub doctor`, which reports the telemetry mode. With no token, the collector only summarizes telemetry in its own log and sends nothing.

## Dashboards and alerts

These live in `observability/grafana/`. Change the JSON there, never in the Grafana UI, because the next apply overwrites UI edits.

- **Pull requests:** workflow `07-grafana-provision.yml` runs `scripts/grafana_provision.py --check`.
- **After a merge to `master`:** the same workflow runs `--apply`. It creates or updates the **SecureHub** folder, the five dashboards (API, Scan lifecycle, Workers and queues, Frontend, Infrastructure) and the `securehub` alert rule group. It can also be started by hand from the Actions tab.
- **Notifications:** alerts are evaluated only for `deployment_environment="production"` and notify the stack's default contact point. Change routing in the Grafana UI (Alerting → Contact points / Notification policies); the script does not manage it.

## Checking that it works

- **Collector:** `./scripts/local_setup/securehub doctor` shows the export mode and collector health. In production, the deploy workflow prints `Collector: running cloud …`, and the smoke test posts to `/otlp/v1/traces`.
- **Grafana → Explore:**
  - **Prometheus** (`grafanacloud-hopefulchair3342-prom`): `securehub_scan_transitions_total{deployment_environment="production"}`
  - **Tempo** (`…-traces`): search `service.name = platform`. One scan is one trace, from the browser click through the API, the outbox relay, the scanner job and the findings consumer.
  - **Loki** (`…-logs`): `{service_name="platform"}`. Log records carry `trace_id` and `correlation_id`.
- **Token check from a shell**, using the values in `.env`:
  ```bash
  set -a; . ./.env; set +a
  curl -s -o /dev/null -w "%{http_code}\n" -u "$GRAFANA_CLOUD_INSTANCE_ID:$GRAFANA_CLOUD_OTLP_TOKEN" \
    -H "Content-Type: application/json" -d '{"resourceSpans":[]}' "$GRAFANA_CLOUD_OTLP_ENDPOINT/v1/traces"
  ```
  - `200` means the token works.
  - `401` means the token or instance ID is wrong.

## Rules

- **Never** paste a token into chat, an issue, a commit or a log. If that happens, revoke it in grafana.com → Access policies and issue a new one.
- **Telemetry is redacted at the source and again in the collector:**
  - **URLs:** query strings, user info and Telegram bot tokens are removed.
  - **Headers:** `Authorization`, cookie and client addresses are dropped.
  - **Logs:** credential-like text and emails are redacted, and exception text is not logged.
  - **Not exported:** finding evidence, source code and secrets.
- **Metric labels must stay bounded:** project, scan, job and user IDs belong on spans and logs, never on metrics. A unit test enforces this.
- **Free-tier limits** (check the Billing/Usage dashboard): about 10k active metric series, about 50 GB a month of logs and traces, and 14-day retention. In production the collector keeps every error trace and every trace slower than 2 s, plus 25% of the rest.
