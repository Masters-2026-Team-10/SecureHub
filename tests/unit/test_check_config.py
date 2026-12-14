"""Preflight check for an environment's GitHub secrets and variables."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "infrastructure" / "scripts" / "check-config.sh"

# Values arrive under neutral names; reports use the environment's GitHub names.
INFRA = {
    "DIGITALOCEAN_TOKEN": "dop_v1_unit-test-token-value",
    "TOFU_STATE_PASSPHRASE": "unit-test-passphrase-value",
    "ACME_EMAIL": "ops@example.invalid",
}
DEPLOY = {
    "DIGITALOCEAN_TOKEN": "dop_v1_unit-test-token-value",
    "GHCR_PULL_TOKEN": "unit-test-ghcr-token",
    "GHCR_PULL_USERNAME": "unit-test-user",
    "SESSION_SECRET": "unit-test-session",
    "INTERNAL_TOKEN": "unit-test-internal",
    "SCANNER_SAST_CLAIM_TOKEN": "unit-test-scanner-sast-claim-secret-long-enough",
    "SCANNER_DAST_CLAIM_TOKEN": "unit-test-scanner-dast-claim-secret-long-enough",
    "SCANNER_EGRESS_SECRET": "unit-test-scanner-egress-secret-long-enough",
    "POSTGRES_PASSWORD": "unit-test-postgres",
    "RABBITMQ_PASSWORD": "unit-test-rabbitmq",
    "RABBITMQ_SAST_PASSWORD": "unit-test-rabbitmq-sast-secret-long-enough",
    "RABBITMQ_DAST_PASSWORD": "unit-test-rabbitmq-dast-secret-long-enough",
    "KEDA_RABBITMQ_PASSWORD": "unit-test-keda",
    "DUCKDNS_TOKEN": "unit-test-duckdns",
    "DUCKDNS_SUBDOMAIN": "securehub-preprod",
    "ACME_EMAIL": "ops@example.invalid",
    "GRAFANA_CLOUD_OTLP_TOKEN": "unit-test-grafana",
    # preprod switches the in-cluster PostgreSQL off, so it names the external one.
    "DATABASE_URL": "postgresql://unit-test@db.example.invalid:5432/postgres",
}


def run(environment: str, stage: str, values: dict[str, str], *flags: str) -> subprocess.CompletedProcess[str]:
    env = {"PATH": os.environ["PATH"], **values}
    return subprocess.run(
        ["sh", str(SCRIPT), environment, stage, *flags], env=env, capture_output=True, text=True, check=False
    )


@pytest.mark.parametrize(("stage", "values"), [("infra", INFRA), ("deploy", DEPLOY)])
def test_passes_when_every_required_name_is_set(stage, values):
    result = run("preprod", stage, values)

    assert result.returncode == 0, result.stdout + result.stderr
    assert f"preprod {stage} configuration: PASS" in result.stdout


@pytest.mark.parametrize(("stage", "values"), [("infra", INFRA), ("deploy", DEPLOY)])
def test_lists_every_missing_github_name_without_printing_values(stage, values):
    result = run("preprod", stage, {})

    assert result.returncode == 1
    for name in values:
        assert f"::error::PREPROD_{name} is not set" in result.stdout
    output = result.stdout + result.stderr
    assert not any(value in output for value in {**INFRA, **DEPLOY}.values())


@pytest.mark.parametrize(("environment", "prefix"), [("prod", "PROD"), ("pre-prod", "PRE_PROD")])
def test_reported_names_follow_the_environment(environment, prefix):
    result = run(environment, "infra", {})

    assert f"::error::{prefix}_DIGITALOCEAN_TOKEN is not set" in result.stdout
    assert "PREPROD_" not in result.stdout


def test_reports_only_the_missing_name_and_never_the_present_values():
    values = {k: v for k, v in INFRA.items() if k != "DIGITALOCEAN_TOKEN"}

    result = run("preprod", "infra", values)

    assert result.returncode == 1
    assert result.stdout.count("::error::") == 1
    assert "PREPROD_DIGITALOCEAN_TOKEN is not set" in result.stdout
    assert INFRA["TOFU_STATE_PASSPHRASE"] not in result.stdout + result.stderr


@pytest.mark.parametrize(
    ("override", "message"),
    [
        ({"TOFU_STATE_PASSPHRASE": "too-short"}, "PREPROD_TOFU_STATE_PASSPHRASE must be at least 16 characters"),
    ],
)
def test_rejects_malformed_infra_values(override, message):
    result = run("preprod", "infra", {**INFRA, **override})

    assert result.returncode == 1
    assert message in result.stdout
    assert next(iter(override.values())) not in result.stdout


def test_rejects_malformed_acme_email():
    result = run("preprod", "deploy", {**DEPLOY, "ACME_EMAIL": "not-an-email"})

    assert result.returncode == 1
    assert "PREPROD_ACME_EMAIL must be an email address" in result.stdout


def test_optional_names_only_warn():
    result = run("preprod", "deploy", DEPLOY)

    assert result.returncode == 0
    assert "::warning::PREPROD_COGNITO_USER_POOL_ID is not set" in result.stdout


def test_warn_only_reports_missing_names_as_warnings_and_succeeds():
    result = run("preprod", "deploy", {}, "--warn-only")

    assert result.returncode == 0
    assert "::warning::PREPROD_DIGITALOCEAN_TOKEN is not set" in result.stdout
    assert "::error::" not in result.stdout


@pytest.mark.parametrize(("environment", "stage"), [("preprod", "prod"), ("", "infra"), ("Preprod", "infra")])
def test_bad_arguments_are_a_usage_error(environment, stage):
    assert run(environment, stage, INFRA).returncode == 2


def test_external_database_url_is_required_only_where_postgres_is_switched_off():
    without_url = {k: v for k, v in DEPLOY.items() if k != "DATABASE_URL"}

    preprod = run("preprod", "deploy", without_url)
    assert preprod.returncode == 1
    assert "::error::PREPROD_DATABASE_URL is not set" in preprod.stdout

    # An environment without its own values keeps the in-cluster database.
    other = run("sandbox", "deploy", without_url)
    assert other.returncode == 0, other.stdout + other.stderr


def test_external_database_url_must_be_a_postgresql_url():
    result = run("preprod", "deploy", {**DEPLOY, "DATABASE_URL": "mysql://db:3306/app"})

    assert result.returncode == 1
    assert "PREPROD_DATABASE_URL must be a postgresql:// URL" in result.stdout
    assert "mysql://" not in result.stdout


def test_external_database_url_rejects_the_transaction_pooler_port():
    result = run("preprod", "deploy", {**DEPLOY, "DATABASE_URL": "postgresql://unit-test@db.example.invalid:6543/postgres"})

    assert result.returncode == 1
    assert "must use the session pooler (port 5432), not the transaction pooler (port 6543)" in result.stdout
    assert "6543/postgres" not in result.stdout


def test_external_database_url_allows_the_session_pooler_port():
    result = run("preprod", "deploy", {**DEPLOY, "DATABASE_URL": "postgresql://unit-test@db.example.invalid:5432/postgres?sslmode=require"})

    assert result.returncode == 0, result.stdout + result.stderr


def test_external_database_url_without_sslmode_only_warns():
    result = run("preprod", "deploy", {**DEPLOY, "DATABASE_URL": "postgresql://unit-test@db.example.invalid:5432/postgres"})

    assert result.returncode == 0, result.stdout + result.stderr
    assert "::warning::PREPROD_DATABASE_URL has no sslmode=" in result.stdout
