# Load and stress tests

`securehub.js` is a k6 script that signs in once per virtual user and then reads the pages the console uses most (findings, dashboard, scans, projects, notifications, current user, app shell), through the web container's `/api` proxy as a browser does.

| Profile | Users | Thresholds |
|---|---|---|
| `load` | ramp to 50, hold 3 min | p95 < 500 ms, p99 < 1.5 s, errors < 1% (enforced) |
| `stress` | 50 → 100 → 200 → 300, 1 min each | p95 < 2 s, errors < 5% (recorded only) |

Run it from a container on the stack's network, with the API rate limit raised in `.env` (`API_RATE_LIMIT_REQUESTS`) so the test measures the system rather than the limiter:

```sh
docker run --rm --network securehub_control -v "$PWD/tests/load:/scripts" \
  -e PROFILE=load -e E2E_EMAIL=owner@demo.local -e E2E_PASSWORD="$LOCAL_DEMO_PASSWORD" \
  grafana/k6 run /scripts/securehub.js
```

Results of the Phase 1 runs are in `docs/test-evidence/phase-1/load-stress/`.
