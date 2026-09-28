# Scanner workers

Each child directory is an independently built scanner microservice with its own source, dependencies, Dockerfile, health endpoint, and normalized-result adapter.

Workers accept only authenticated jobs from the control plane. They must not accept arbitrary commands, images, hooks, or user-supplied execution options. Results must follow `contracts/scanners/result-v1.schema.json`.

To add a scanner, create `services/scanners/<name>/`, register its private URL through `SCANNER_REGISTRY_JSON`, add the service to Compose, and add unit plus acceptance coverage.
