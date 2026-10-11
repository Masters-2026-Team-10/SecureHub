# Scanner workers

Each child directory is an independently built scanner worker with its own source, Dockerfile, health endpoint, and normalized-result adapter. Workers consume durable RabbitMQ jobs with prefetch one, claim attempts through the Scans service, and renew a PostgreSQL-backed lease while the scanner process runs.

Workers accept only versioned job events from the durable scanner queues. They must not accept arbitrary commands, images, hooks, or user-supplied execution options. Each result submission carries the attempt ID and fencing token, normalized output matching `contracts/scanners/result-v1.schema.json`, and the raw scanner JSON. The Scans service stores raw JSON in PostgreSQL; public APIs expose attempt metadata but not raw reports. A worker acknowledges a RabbitMQ delivery only after the Scans service accepts the result or confirms that the delivery is already stale.

Workers receive only the RabbitMQ URL, the internal Scan API token, and the Scan API address; they do not receive `DATABASE_URL` or the general backend `.env` file. Compose places them on a separate worker network with Scans, RabbitMQ, and the other scanner workers, rather than the general control-plane network. Public outbound access is still required for GitHub clones and authorized DAST targets; deployment-level egress filtering is needed to block private, reserved, and metadata IP ranges, including redirect and DNS-rebinding paths.

The current durable queues are `securehub.scanner.sast` and `securehub.scanner.dast`. Each container processes one job at a time; run more worker replicas to add capacity. To add another scanner, define its queue/routing contract and worker identity, then update the Scans registry, Compose, and event contracts.
