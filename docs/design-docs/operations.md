# Operations and recovery

- `./scripts/local_setup/securehub doctor` performs non-mutating prerequisite checks.
- `./scripts/local_setup/securehub local status` and `logs` inspect the local deployment.
- `./scripts/local_setup/securehub local backup` creates a timestamped compressed logical PostgreSQL dump. MinIO backup coordination is not implemented yet, so this is not a complete evidence backup.
- On Windows PowerShell, use `.\scripts\local_setup\securehub.ps1` for `doctor`, `setup`, `configure integrations`, and all `local` lifecycle commands. Windows backups are uncompressed `.sql` files copied directly through Docker to avoid PowerShell encoding changes.
- Restore requires typing `yes`; reset also requires confirmation and removes named volumes.
- Do not treat image rollback as database rollback. Only deploy backward-compatible migrations; capture a database/object manifest before upgrade.
- Inspect RabbitMQ dead letters through the private management endpoint or container CLI. Controlled replay is not implemented.
- Rotate secrets by stopping services, updating `.env` without printing values, updating dependent credentials, restarting, and validating readiness.
- Ordinary startup never regenerates `.env`. The file is mode 0600 and ignored.

## Telemetry

- Traces, metrics and logs go to the team's Grafana Cloud stack through the OpenTelemetry Collector. Setup, tokens, dashboards and alerts are described in [observability-grafana-cloud.md](observability-grafana-cloud.md).
- `doctor` reports whether telemetry is exported to Grafana Cloud or only summarized in the collector log, and whether the collector is healthy.
- The production deploy prints the collector mode, and the smoke test checks the browser telemetry path `/otlp/v1/traces`.
- To rotate a Grafana token, revoke it in grafana.com → Access policies, issue a new one, update the GitHub secret (or local `.env`) and redeploy (or restart the collector).
- Optional [Langfuse](https://langfuse.com) LLM tracing records the AI/LLM calls (model, token usage, cost, redacted prompts) as Langfuse traces alongside Grafana. It is disabled unless `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and `LANGFUSE_BASE_URL` are set in `.env` (or the corresponding GitHub secrets in Kubernetes); see the README's "Langfuse LLM tracing" section.

Recovery limits: no point-in-time recovery, off-site copy, automated retention cleanup, or restore verification exists in the baseline.
