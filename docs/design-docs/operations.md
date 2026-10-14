# Operations and recovery

- `./scripts/local_setup/securehub doctor` performs non-mutating prerequisite checks.
- `./scripts/local_setup/securehub local status` and `logs` inspect the local deployment.
- `./scripts/local_setup/securehub local backup` creates a timestamped compressed logical PostgreSQL dump. It includes raw scanner reports stored in `scan_attempt_results.raw_report_json`; RabbitMQ state is not included, so this is not a coordinated full-platform backup. MinIO/S3 is currently unused by scanner evidence storage.
- On Windows PowerShell, use `.\scripts\local_setup\securehub.ps1` for `doctor`, `setup`, `configure integrations`, and all `local` lifecycle commands. Windows backups are uncompressed `.sql` files copied directly through Docker to avoid PowerShell encoding changes.
- Restore requires typing `yes`; reset also requires confirmation and removes named volumes.
- Do not treat image rollback as database rollback. Only deploy backward-compatible migrations; capture a database/object manifest before upgrade.
- Inspect RabbitMQ dead letters through the private management endpoint or container CLI. Controlled replay is not implemented.
- Rotate secrets by stopping services, updating `.env` without printing values, updating dependent credentials, restarting, and validating readiness.
- Ordinary startup never regenerates `.env`. The file is mode 0600 and ignored.

Recovery limits: no point-in-time recovery, off-site copy, automated retention cleanup, or restore verification exists in the baseline.
