"""Rendering of the preprod Kubernetes Secrets from PREPROD_* values."""

from __future__ import annotations

import base64
import importlib.util
import json
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
_SPEC = importlib.util.spec_from_file_location(
    "preprod_secrets", REPO_ROOT / "infrastructure" / "scripts" / "preprod_secrets.py"
)
preprod_secrets = importlib.util.module_from_spec(_SPEC)
sys.modules["preprod_secrets"] = preprod_secrets
_SPEC.loader.exec_module(preprod_secrets)

# Passwords with the characters base64 produces, which must be URL-encoded.
ENV = {
    "PREPROD_SESSION_SECRET": "session-value",
    "PREPROD_INTERNAL_TOKEN": "internal-value",
    "PREPROD_POSTGRES_PASSWORD": "pg/pass+word=",
    "PREPROD_RABBITMQ_PASSWORD": "mq/pass+word=",
    "PREPROD_KEDA_RABBITMQ_PASSWORD": "keda/pass+word=",
    "PREPROD_GRAFANA_CLOUD_OTLP_TOKEN": "grafana-value",
    "PREPROD_DUCKDNS_TOKEN": "duckdns-value",
    "PREPROD_DUCKDNS_SUBDOMAIN": "securehub-preprod",
    "PREPROD_GHCR_PULL_USERNAME": "puller",
    "PREPROD_GHCR_PULL_TOKEN": "ghcr-value",
}


def by_name(secrets):
    return {item["metadata"]["name"]: item for item in secrets}


def test_renders_every_secret_the_charts_reference():
    secrets = by_name(preprod_secrets.build_secrets(ENV))

    assert set(secrets) == {"securehub-app", "grafana-cloud", "duckdns", "keda-rabbitmq", "ghcr-pull"}
    assert all(item["metadata"]["namespace"] == "securehub" for item in secrets.values())
    assert secrets["ghcr-pull"]["type"] == "kubernetes.io/dockerconfigjson"


def test_connection_urls_encode_passwords_and_use_service_names():
    data = preprod_secrets.app_secret_data(ENV)

    database = urlsplit(data["DATABASE_URL"])
    assert (database.hostname, database.port, database.username) == ("postgres", 5432, "securehub")
    assert unquote(database.password) == ENV["PREPROD_POSTGRES_PASSWORD"]
    assert "/" not in database.password and "+" not in database.password

    broker = urlsplit(data["RABBITMQ_URL"])
    assert (broker.hostname, broker.port) == ("rabbitmq", 5672)
    assert unquote(broker.password) == ENV["PREPROD_RABBITMQ_PASSWORD"]
    assert broker.path == "/%2f"


def test_keda_host_uses_the_read_only_monitoring_user():
    data = preprod_secrets.keda_secret_data(ENV)

    host = urlsplit(data["host"])
    assert host.username == "keda"
    assert unquote(host.password) == ENV["PREPROD_KEDA_RABBITMQ_PASSWORD"]
    assert host.hostname == "rabbitmq.securehub.svc.cluster.local"


def test_registry_secret_is_a_valid_docker_config():
    config = json.loads(preprod_secrets.registry_secret_data(ENV)[".dockerconfigjson"])

    entry = config["auths"]["ghcr.io"]
    assert base64.b64decode(entry["auth"]).decode() == "puller:ghcr-value"


def test_optional_secrets_are_added_only_when_set():
    assert "AI_API_KEY" not in preprod_secrets.app_secret_data(ENV)
    assert preprod_secrets.app_secret_data({**ENV, "PREPROD_AI_API_KEY": "ai"})["AI_API_KEY"] == "ai"


def test_missing_secret_fails_naming_it_without_values(capsys):
    env = {k: v for k, v in ENV.items() if k != "PREPROD_GRAFANA_CLOUD_OTLP_TOKEN"}

    assert preprod_secrets.main(["manifest"], env) == 1

    out = capsys.readouterr()
    assert "PREPROD_GRAFANA_CLOUD_OTLP_TOKEN is not set" in out.err
    assert out.out == ""
    assert not any(value in out.err for value in ENV.values())


def test_checksum_changes_only_when_a_value_changes():
    first = preprod_secrets.checksum(preprod_secrets.build_secrets(ENV))

    assert preprod_secrets.checksum(preprod_secrets.build_secrets(dict(ENV))) == first
    changed = preprod_secrets.build_secrets({**ENV, "PREPROD_SESSION_SECRET": "rotated"})
    assert preprod_secrets.checksum(changed) != first


def test_checksum_output_contains_no_secret_values(capsys):
    assert preprod_secrets.main(["checksum"], ENV) == 0

    output = capsys.readouterr().out
    assert len(output.strip()) == 64
    assert not any(value in output for value in ENV.values())
