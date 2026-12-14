"""Rendering of an environment's Kubernetes Secrets from its GitHub secrets."""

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
    "render_secrets", REPO_ROOT / "infrastructure" / "scripts" / "render_secrets.py"
)
render_secrets = importlib.util.module_from_spec(_SPEC)
sys.modules["render_secrets"] = render_secrets
_SPEC.loader.exec_module(render_secrets)

# Neutral names, as the workflow passes them. Passwords use the characters
# base64 produces, which must be URL-encoded.
ENV = {
    "SESSION_SECRET": "session-value",
    "INTERNAL_TOKEN": "internal-value",
    "SCANNER_SAST_CLAIM_TOKEN": "scanner-sast-claim-value",
    "SCANNER_DAST_CLAIM_TOKEN": "scanner-dast-claim-value",
    "SCANNER_EGRESS_SECRET": "scanner-egress-secret-value-long-enough",
    "POSTGRES_PASSWORD": "pg/pass+word=",
    "RABBITMQ_PASSWORD": "mq/pass+word=",
    "RABBITMQ_SAST_PASSWORD": "sast/pass+word=",
    "RABBITMQ_DAST_PASSWORD": "dast/pass+word=",
    "KEDA_RABBITMQ_PASSWORD": "keda/pass+word=",
    "GRAFANA_CLOUD_OTLP_TOKEN": "grafana-value",
    "DUCKDNS_TOKEN": "duckdns-value",
    "DUCKDNS_SUBDOMAIN": "securehub-preprod",
    "GHCR_PULL_USERNAME": "puller",
    "GHCR_PULL_TOKEN": "ghcr-value",
}


def values(env=ENV, environment="preprod"):
    return render_secrets.Values(environment, env)


def by_name(secrets):
    return {item["metadata"]["name"]: item for item in secrets}


def test_renders_every_secret_the_charts_reference():
    secrets = by_name(render_secrets.build_secrets("preprod", ENV))

    assert set(secrets) == {"securehub-app", "grafana-cloud", "duckdns", "keda-rabbitmq", "ghcr-pull"}
    assert all(item["metadata"]["namespace"] == "securehub" for item in secrets.values())
    assert secrets["ghcr-pull"]["type"] == "kubernetes.io/dockerconfigjson"


def test_connection_urls_encode_passwords_and_use_service_names():
    data = render_secrets.app_secret_data(values())

    database = urlsplit(data["DATABASE_URL"])
    assert (database.hostname, database.port, database.username) == ("postgres", 5432, "securehub")
    assert unquote(database.password) == ENV["POSTGRES_PASSWORD"]
    assert "/" not in database.password and "+" not in database.password

    broker = urlsplit(data["RABBITMQ_URL"])
    assert (broker.hostname, broker.port) == ("rabbitmq", 5672)
    assert unquote(broker.password) == ENV["RABBITMQ_PASSWORD"]
    assert broker.path == "/%2f"

    sast_broker = urlsplit(data["SCANNER_SAST_RABBITMQ_URL"])
    dast_broker = urlsplit(data["SCANNER_DAST_RABBITMQ_URL"])
    assert sast_broker.username == "securehub-sast"
    assert unquote(sast_broker.password) == ENV["RABBITMQ_SAST_PASSWORD"]
    assert dast_broker.username == "securehub-dast"
    assert unquote(dast_broker.password) == ENV["RABBITMQ_DAST_PASSWORD"]


def test_external_database_url_replaces_the_in_cluster_address():
    external = "postgresql://postgres.ref:secret@pooler.example.com:5432/postgres?sslmode=require"
    data = render_secrets.app_secret_data(values({**ENV, "DATABASE_URL": external}))

    assert data["DATABASE_URL"] == external
    assert urlsplit(data["RABBITMQ_URL"]).hostname == "rabbitmq"


def test_external_database_url_must_be_a_postgresql_url():
    with pytest.raises(render_secrets.MissingSecretError, match="PREPROD_DATABASE_URL"):
        render_secrets.app_secret_data(values({**ENV, "DATABASE_URL": "mysql://db:3306/x"}))


def test_external_database_url_rejects_the_transaction_pooler_port():
    with pytest.raises(render_secrets.MissingSecretError, match="session pooler"):
        render_secrets.app_secret_data(values({**ENV, "DATABASE_URL": "postgresql://ref:pw@pooler.example.com:6543/postgres"}))


def test_external_database_url_allows_the_session_pooler_port():
    data = render_secrets.app_secret_data(values({**ENV, "DATABASE_URL": "postgresql://ref:pw@pooler.example.com:5432/postgres?sslmode=require"}))

    assert data["DATABASE_URL"].endswith(":5432/postgres?sslmode=require")


def test_keda_host_uses_the_read_only_monitoring_user():
    data = render_secrets.keda_secret_data(values())

    host = urlsplit(data["host"])
    assert host.username == "keda"
    assert unquote(host.password) == ENV["KEDA_RABBITMQ_PASSWORD"]
    assert host.hostname == "rabbitmq.securehub.svc.cluster.local"


def test_registry_secret_is_a_valid_docker_config():
    config = json.loads(render_secrets.registry_secret_data(values())[".dockerconfigjson"])

    entry = config["auths"]["ghcr.io"]
    assert base64.b64decode(entry["auth"]).decode() == "puller:ghcr-value"


def test_optional_secrets_are_added_only_when_set():
    assert "AI_API_KEY" not in render_secrets.app_secret_data(values())
    assert render_secrets.app_secret_data(values({**ENV, "AI_API_KEY": "ai"}))["AI_API_KEY"] == "ai"


@pytest.mark.parametrize(("environment", "prefix"), [("preprod", "PREPROD"), ("prod", "PROD"), ("pre-prod", "PRE_PROD")])
def test_missing_secret_is_named_by_its_github_name_without_values(capsys, environment, prefix):
    env = {k: v for k, v in ENV.items() if k != "GRAFANA_CLOUD_OTLP_TOKEN"}

    assert render_secrets.main([environment, "manifest"], env) == 1

    out = capsys.readouterr()
    assert f"{prefix}_GRAFANA_CLOUD_OTLP_TOKEN is not set" in out.err
    assert out.out == ""
    assert not any(value in out.err for value in ENV.values())


def test_checksum_changes_only_when_a_value_changes():
    first = render_secrets.checksum(render_secrets.build_secrets("preprod", ENV))

    assert render_secrets.checksum(render_secrets.build_secrets("preprod", dict(ENV))) == first
    changed = render_secrets.build_secrets("preprod", {**ENV, "SESSION_SECRET": "rotated"})
    assert render_secrets.checksum(changed) != first


def test_checksum_output_contains_no_secret_values(capsys):
    assert render_secrets.main(["preprod", "checksum"], ENV) == 0

    output = capsys.readouterr().out
    assert len(output.strip()) == 64
    assert not any(value in output for value in ENV.values())


@pytest.mark.parametrize("argv", [["preprod"], ["Preprod", "manifest"], ["preprod", "show"], []])
def test_bad_arguments_are_a_usage_error(argv):
    assert render_secrets.main(argv, ENV) == 2
