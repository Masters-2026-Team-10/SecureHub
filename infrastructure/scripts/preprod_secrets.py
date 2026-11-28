#!/usr/bin/env python3
"""Render the preprod Kubernetes Secrets from the PREPROD_* GitHub secrets.

The deploy workflow maps each GitHub secret into the environment under its own
name and pipes `preprod_secrets.py manifest` into `kubectl apply -f -`. Secret
values only ever go to stdout as a manifest; nothing is logged. The chart never
sees a value: it references these Secrets by name.

`preprod_secrets.py checksum` prints a digest of all secret data, which the
workflow stamps on the pods so they restart when a secret changes.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import sys
from collections.abc import Mapping
from urllib.parse import quote

NAMESPACE = "securehub"

# Key in the securehub-app Secret -> GitHub secret it comes from.
APP_SECRET_SOURCES = {
    "SESSION_SECRET": "PREPROD_SESSION_SECRET",
    "INTERNAL_TOKEN": "PREPROD_INTERNAL_TOKEN",
    "POSTGRES_PASSWORD": "PREPROD_POSTGRES_PASSWORD",
    "RABBITMQ_PASSWORD": "PREPROD_RABBITMQ_PASSWORD",
}
# Set only when the GitHub secret exists; the feature stays off otherwise.
OPTIONAL_APP_SECRET_SOURCES = {
    "AI_API_KEY": "PREPROD_AI_API_KEY",
    "TELEGRAM_BOT_TOKEN": "PREPROD_TELEGRAM_BOT_TOKEN",
}
# Built here from the passwords and in-cluster service names.
DERIVED_APP_SECRET_KEYS = ("DATABASE_URL", "RABBITMQ_URL")


class MissingSecretError(RuntimeError):
    """A required PREPROD_* value is not set."""


def _required(env: Mapping[str, str], name: str) -> str:
    value = env.get(name, "")
    if not value:
        raise MissingSecretError(f"{name} is not set")
    return value


def _secret(name: str, data: dict[str, str], secret_type: str = "Opaque") -> dict:
    return {
        "apiVersion": "v1",
        "kind": "Secret",
        "metadata": {"name": name, "namespace": NAMESPACE},
        "type": secret_type,
        "stringData": data,
    }


def app_secret_data(env: Mapping[str, str]) -> dict[str, str]:
    data = {key: _required(env, source) for key, source in APP_SECRET_SOURCES.items()}
    for key, source in OPTIONAL_APP_SECRET_SOURCES.items():
        if env.get(source):
            data[key] = env[source]
    postgres = quote(data["POSTGRES_PASSWORD"], safe="")
    rabbitmq = quote(data["RABBITMQ_PASSWORD"], safe="")
    data["DATABASE_URL"] = f"postgresql://securehub:{postgres}@postgres:5432/securehub"
    data["RABBITMQ_URL"] = f"amqp://securehub:{rabbitmq}@rabbitmq:5672/%2f"
    return data


def registry_secret_data(env: Mapping[str, str]) -> dict[str, str]:
    username = _required(env, "PREPROD_GHCR_PULL_USERNAME")
    token = _required(env, "PREPROD_GHCR_PULL_TOKEN")
    auth = base64.b64encode(f"{username}:{token}".encode()).decode()
    config = {"auths": {"ghcr.io": {"username": username, "password": token, "auth": auth}}}
    return {".dockerconfigjson": json.dumps(config, separators=(",", ":"))}


def keda_secret_data(env: Mapping[str, str]) -> dict[str, str]:
    password = _required(env, "PREPROD_KEDA_RABBITMQ_PASSWORD")
    host = f"http://keda:{quote(password, safe='')}@rabbitmq.{NAMESPACE}.svc.cluster.local:15672/"
    return {"password": password, "host": host}


def build_secrets(env: Mapping[str, str]) -> list[dict]:
    return [
        _secret("securehub-app", app_secret_data(env)),
        _secret("grafana-cloud", {"GRAFANA_CLOUD_OTLP_TOKEN": _required(env, "PREPROD_GRAFANA_CLOUD_OTLP_TOKEN")}),
        _secret(
            "duckdns",
            {
                "DUCKDNS_TOKEN": _required(env, "PREPROD_DUCKDNS_TOKEN"),
                "DUCKDNS_SUBDOMAIN": _required(env, "PREPROD_DUCKDNS_SUBDOMAIN"),
            },
        ),
        _secret("keda-rabbitmq", keda_secret_data(env)),
        _secret("ghcr-pull", registry_secret_data(env), "kubernetes.io/dockerconfigjson"),
    ]


def checksum(secrets: list[dict]) -> str:
    canonical = json.dumps(
        {item["metadata"]["name"]: item["stringData"] for item in secrets}, sort_keys=True
    )
    return hashlib.sha256(canonical.encode()).hexdigest()


def main(argv: list[str], env: Mapping[str, str] = os.environ) -> int:
    if len(argv) != 1 or argv[0] not in {"manifest", "checksum"}:
        print("usage: preprod_secrets.py manifest|checksum", file=sys.stderr)
        return 2
    try:
        secrets = build_secrets(env)
    except MissingSecretError as exc:
        print(f"::error::{exc}", file=sys.stderr)
        return 1
    if argv[0] == "manifest":
        json.dump({"apiVersion": "v1", "kind": "List", "items": secrets}, sys.stdout)
    else:
        print(checksum(secrets))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
