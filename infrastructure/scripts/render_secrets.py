#!/usr/bin/env python3
"""Render an environment's Kubernetes Secrets from its GitHub secrets.

GitHub secrets carry the environment prefix (PREPROD_SESSION_SECRET for
preprod); the deploy workflow passes each value under its neutral name
(SESSION_SECRET) and pipes `render_secrets.py <env> manifest` into
`kubectl apply -f -`. Secret values only ever go to stdout as a manifest;
nothing is logged. The charts never see a value: they reference these
Secrets by name.

`render_secrets.py <env> checksum` prints a digest of all secret data, which
the workflow stamps on the pods so they restart when a secret changes.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sys
from collections.abc import Mapping
from urllib.parse import quote

NAMESPACE = "securehub"

# Key in the securehub-app Secret -> neutral name of the value it comes from.
APP_SECRET_SOURCES = {
    "SESSION_SECRET": "SESSION_SECRET",
    "INTERNAL_TOKEN": "INTERNAL_TOKEN",
    "SCANNER_SAST_CLAIM_TOKEN": "SCANNER_SAST_CLAIM_TOKEN",
    "SCANNER_DAST_CLAIM_TOKEN": "SCANNER_DAST_CLAIM_TOKEN",
    "SCANNER_EGRESS_SECRET": "SCANNER_EGRESS_SECRET",
    "POSTGRES_PASSWORD": "POSTGRES_PASSWORD",
    "RABBITMQ_PASSWORD": "RABBITMQ_PASSWORD",
    "RABBITMQ_SAST_PASSWORD": "RABBITMQ_SAST_PASSWORD",
    "RABBITMQ_DAST_PASSWORD": "RABBITMQ_DAST_PASSWORD",
}
# Set only when the GitHub secret exists; the feature stays off otherwise.
OPTIONAL_APP_SECRET_SOURCES = {
    "AI_API_KEY": "AI_API_KEY",
    "TELEGRAM_BOT_TOKEN": "TELEGRAM_BOT_TOKEN",
    "LANGFUSE_PUBLIC_KEY": "LANGFUSE_PUBLIC_KEY",
    "LANGFUSE_SECRET_KEY": "LANGFUSE_SECRET_KEY",
}
# Built here from the passwords and in-cluster service names. An environment
# with an external PostgreSQL sets <ENV>_DATABASE_URL, which replaces the
# in-cluster address.
DERIVED_APP_SECRET_KEYS = (
    "DATABASE_URL",
    "RABBITMQ_URL",
    "SCANNER_SAST_RABBITMQ_URL",
    "SCANNER_DAST_RABBITMQ_URL",
)

ENVIRONMENT_NAME = re.compile(r"^[a-z0-9][a-z0-9-]*$")


class MissingSecretError(RuntimeError):
    """A required value is not set."""


def secret_prefix(environment: str) -> str:
    """GitHub name prefix of an environment: preprod -> PREPROD."""

    return environment.upper().replace("-", "_")


class Values:
    """Reads neutral names and reports missing ones by their GitHub name."""

    def __init__(self, environment: str, env: Mapping[str, str]):
        self.prefix = secret_prefix(environment)
        self.env = env

    def required(self, name: str) -> str:
        value = self.env.get(name, "")
        if not value:
            raise MissingSecretError(f"{self.prefix}_{name} is not set")
        return value

    def optional(self, name: str) -> str:
        return self.env.get(name, "")


def _secret(name: str, data: dict[str, str], secret_type: str = "Opaque") -> dict:
    return {
        "apiVersion": "v1",
        "kind": "Secret",
        "metadata": {"name": name, "namespace": NAMESPACE},
        "type": secret_type,
        "stringData": data,
    }


def app_secret_data(values: Values) -> dict[str, str]:
    data = {key: values.required(source) for key, source in APP_SECRET_SOURCES.items()}
    for key, source in OPTIONAL_APP_SECRET_SOURCES.items():
        if values.optional(source):
            data[key] = values.optional(source)
    postgres = quote(data["POSTGRES_PASSWORD"], safe="")
    rabbitmq = quote(data["RABBITMQ_PASSWORD"], safe="")
    rabbitmq_sast = quote(data["RABBITMQ_SAST_PASSWORD"], safe="")
    rabbitmq_dast = quote(data["RABBITMQ_DAST_PASSWORD"], safe="")
    external = values.optional("DATABASE_URL")
    if external and not external.startswith(("postgresql://", "postgres://")):
        raise MissingSecretError(f"{values.prefix}_DATABASE_URL must be a postgresql:// URL")
    if external:
        # Port 6543 is Supabase's transaction pooler, which cannot run
        # migrations; the session pooler on port 5432 must be used instead.
        hostport = re.split(r"[/?#]", external.rsplit("@", 1)[-1], maxsplit=1)[0]
        if ":" in hostport and hostport.rsplit(":", 1)[-1] == "6543":
            raise MissingSecretError(
                f"{values.prefix}_DATABASE_URL must use the session pooler (port 5432), not the transaction pooler (port 6543)"
            )
    data["DATABASE_URL"] = external or f"postgresql://securehub:{postgres}@postgres:5432/securehub"
    data["RABBITMQ_URL"] = f"amqp://securehub:{rabbitmq}@rabbitmq:5672/%2f"
    data["SCANNER_SAST_RABBITMQ_URL"] = f"amqp://securehub-sast:{rabbitmq_sast}@rabbitmq:5672/%2f"
    data["SCANNER_DAST_RABBITMQ_URL"] = f"amqp://securehub-dast:{rabbitmq_dast}@rabbitmq:5672/%2f"
    return data


def registry_secret_data(values: Values) -> dict[str, str]:
    username = values.required("GHCR_PULL_USERNAME")
    token = values.required("GHCR_PULL_TOKEN")
    auth = base64.b64encode(f"{username}:{token}".encode()).decode()
    config = {"auths": {"ghcr.io": {"username": username, "password": token, "auth": auth}}}
    return {".dockerconfigjson": json.dumps(config, separators=(",", ":"))}


def keda_secret_data(values: Values) -> dict[str, str]:
    password = values.required("KEDA_RABBITMQ_PASSWORD")
    host = f"http://keda:{quote(password, safe='')}@rabbitmq.{NAMESPACE}.svc.cluster.local:15672/"
    return {"password": password, "host": host}


def build_secrets(environment: str, env: Mapping[str, str]) -> list[dict]:
    values = Values(environment, env)
    return [
        _secret("securehub-app", app_secret_data(values)),
        _secret("grafana-cloud", {"GRAFANA_CLOUD_OTLP_TOKEN": values.required("GRAFANA_CLOUD_OTLP_TOKEN")}),
        _secret(
            "duckdns",
            {
                "DUCKDNS_TOKEN": values.required("DUCKDNS_TOKEN"),
                "DUCKDNS_SUBDOMAIN": values.required("DUCKDNS_SUBDOMAIN"),
            },
        ),
        _secret("keda-rabbitmq", keda_secret_data(values)),
        _secret("ghcr-pull", registry_secret_data(values), "kubernetes.io/dockerconfigjson"),
    ]


def checksum(secrets: list[dict]) -> str:
    canonical = json.dumps(
        {item["metadata"]["name"]: item["stringData"] for item in secrets}, sort_keys=True
    )
    return hashlib.sha256(canonical.encode()).hexdigest()


def main(argv: list[str], env: Mapping[str, str] = os.environ) -> int:
    if len(argv) != 2 or not ENVIRONMENT_NAME.match(argv[0]) or argv[1] not in {"manifest", "checksum"}:
        print("usage: render_secrets.py <environment> manifest|checksum", file=sys.stderr)
        return 2
    environment, command = argv
    try:
        secrets = build_secrets(environment, env)
    except MissingSecretError as exc:
        print(f"::error::{exc}", file=sys.stderr)
        return 1
    if command == "manifest":
        json.dump({"apiVersion": "v1", "kind": "List", "items": secrets}, sys.stdout)
    else:
        print(checksum(secrets))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
