# DAST of SecureHub

`run-dast.sh` runs two OWASP ZAP scans against a local SecureHub stack built from this checkout:

1. **Baseline:** a passive scan of the web app as an anonymous visitor (`zap-baseline.py`).
2. **API:** an active scan of every operation in the platform's OpenAPI schema, signed in as the demo Owner (`zap-api-scan.py`). `prepare_openapi.py` removes logout and password change so the scan keeps its session, and gives path parameters valid IDs.

`compose-dast.yml` starts the stack without host ports, so it runs beside a developer stack. Raise `API_RATE_LIMIT_REQUESTS` in its `.env` so the scan measures the application rather than the rate limiter. Commands are in the header of `run-dast.sh`.

Results of the Phase 1 run are in `docs/test-evidence/phase-1/dast/`.
