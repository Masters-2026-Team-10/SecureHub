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
    "DO_REGION": "sgp1",
    "ACME_EMAIL": "ops@example.invalid",
}
DEPLOY = {
    "KUBECONFIG_DEPLOYER": "unit-test-kubeconfig",
    "GHCR_PULL_TOKEN": "unit-test-ghcr-token",
    "GHCR_PULL_USERNAME": "unit-test-user",
    "SESSION_SECRET": "unit-test-session",
    "INTERNAL_TOKEN": "unit-test-internal",
    "POSTGRES_PASSWORD": "unit-test-postgres",
    "RABBITMQ_PASSWORD": "unit-test-rabbitmq",
    "KEDA_RABBITMQ_PASSWORD": "unit-test-keda",
    "DUCKDNS_TOKEN": "unit-test-duckdns",
    "DUCKDNS_SUBDOMAIN": "securehub-preprod",
    "ACME_EMAIL": "ops@example.invalid",
    "GRAFANA_CLOUD_OTLP_TOKEN": "unit-test-grafana",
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
        ({"DO_REGION": "Singapore"}, "PREPROD_DO_REGION must be a region slug"),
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
    assert "::warning::PREPROD_KUBECONFIG_DEPLOYER is not set" in result.stdout
    assert "::error::" not in result.stdout


@pytest.mark.parametrize(("environment", "stage"), [("preprod", "prod"), ("", "infra"), ("Preprod", "infra")])
def test_bad_arguments_are_a_usage_error(environment, stage):
    assert run(environment, stage, INFRA).returncode == 2
