# Observability & Audit Spec

## 1. Goal

An operator must be able to answer: **"What happened to scan `12345` from creation until completion?"** using `scan_id`, `job_id` and `correlation_id`.

## 2. Structured Logging

Logs are structured (JSON). Required fields where applicable:

```text
timestamp, service, level, message,
scan_id, job_id, project_id, worker_id,
correlation_id, request_id, event_id
```

**Must not appear in logs:** passwords, access tokens, API keys, full source code, authentication cookies, unnecessary personal information.

## 3. Distributed Tracing

A correlation ID follows a request end to end:

```text
API request > Scan Service > Outbox > RabbitMQ > Worker > Findings Service
```

The correlation ID is stored on the outbox event and in the job message so the worker can continue the trace. Tracing must not become a vehicle for exposing sensitive payloads.

## 4. Metrics

| Area | Metrics |
| --- | --- |
| API | Request rate, error rate, latency, authentication failures, authorization failures, rate-limit events |
| RabbitMQ | Queue depth, message age, consumer count, unacknowledged messages, redeliveries, DLQ count |
| Scan Service | Scans created, scan duration, queue wait time, claim failures, lease expirations, reaped jobs, cancellation count, timeout count |
| Workers | CPU, memory, disk usage, scanner execution duration, scanner failure rate, network errors |
| Findings | Findings per scan, ingestion failures, duplicate findings, processing latency |
| AI | Requests, latency, token usage, provider errors, rate limits, estimated cost |

## 5. Audit Logging

Security-sensitive actions are recorded in an append-oriented log that ordinary users cannot modify.

| Audited actions |
| --- |
| User logged in |
| Project created |
| User added to project |
| Scan initiated |
| Scan cancelled |
| Finding suppressed |
| Finding resolved |
| AI summary requested |
| Project credentials changed |

Each audit record includes actor, action, target resource, timestamp, outcome and correlation ID.

## 6. Alerting Candidates

- Rising claim failures or lease expirations (worker health problem)
- DLQ count above zero
- Queue message age exceeding expected wait
- Spike in authorization failures (possible account compromise)
- Unusual AI token or cost growth
