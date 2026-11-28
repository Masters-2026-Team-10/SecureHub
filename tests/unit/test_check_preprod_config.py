"""Preflight check for the preprod secrets and variables."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "infrastructure" / "scripts" / "check-preprod-config.sh"

INFRA = {
    "PREPROD_DIGITALOCEAN_TOKEN": "dop_v1_unit-test-token-value",
    "PREPROD_TOFU_STATE_PASSPHRASE": "unit-test-passphrase-value",
    "PREPROD_DO_REGION": "sgp1",
    "PREPROD_ACME_EMAIL": "ops@example.invalid",
}
DEPLOY = {
    "PREPROD_KUBECONFIG_DEPLOYER": "unit-test-kubeconfig",
    "PREPROD_GHCR_PULL_TOKEN": "unit-test-ghcr-token",
    "PREPROD_GHCR_PULL_USERNAME": "unit-test-user",
    "PREPROD_SESSION_SECRET": "unit-test-session",
    "PREPROD_INTERNAL_TOKEN": "unit-test-internal",
    "PREPROD_POSTGRES_PASSWORD": "unit-test-postgres",
    "PREPROD_RABBITMQ_PASSWORD": "unit-test-rabbitmq",
    "PREPROD_KEDA_RABBITMQ_PASSWORD": "unit-test-keda",
    "PREPROD_DUCKDNS_TOKEN": "unit-test-duckdns",
    "PREPROD_DUCKDNS_SUBDOMAIN": "securehub-preprod",
    "PREPROD_ACME_EMAIL": "ops@example.invalid",
    "PREPROD_GRAFANA_CLOUD_OTLP_TOKEN": "unit-test-grafana",
}


def run(stage: str, values: dict[str, str], *flags: str) -> subprocess.CompletedProcess[str]:
    env = {"PATH": os.environ["PATH"], **values}
    return subprocess.run(["sh", str(SCRIPT), stage, *flags], env=env, capture_output=True, text=True, check=False)


@pytest.mark.parametrize(("stage", "values"), [("infra", INFRA), ("deploy", DEPLOY)])
def test_passes_when_every_required_name_is_set(stage, values):
    result = run(stage, values)

    assert result.returncode == 0, result.stdout + result.stderr
    assert f"Preprod {stage} configuration: PASS" in result.stdout


@pytest.mark.parametrize(("stage", "values"), [("infra", INFRA), ("deploy", DEPLOY)])
def test_lists_every_missing_name_without_printing_values(stage, values):
    result = run(stage, {})

    assert result.returncode == 1
    for name in values:
        assert f"::error::{name} is not set" in result.stdout
    output = result.stdout + result.stderr
    assert not any(value in output for value in {**INFRA, **DEPLOY}.values())


def test_reports_only_the_missing_name_and_never_the_present_values():
    values = {k: v for k, v in INFRA.items() if k != "PREPROD_DIGITALOCEAN_TOKEN"}

    result = run("infra", values)

    assert result.returncode == 1
    assert result.stdout.count("::error::") == 1
    assert "PREPROD_DIGITALOCEAN_TOKEN is not set" in result.stdout
    assert INFRA["PREPROD_TOFU_STATE_PASSPHRASE"] not in result.stdout + result.stderr


@pytest.mark.parametrize(
    ("override", "message"),
    [
        ({"PREPROD_TOFU_STATE_PASSPHRASE": "too-short"}, "at least 16 characters"),
        ({"PREPROD_DO_REGION": "Singapore"}, "region slug"),
    ],
)
def test_rejects_malformed_infra_values(override, message):
    result = run("infra", {**INFRA, **override})

    assert result.returncode == 1
    assert message in result.stdout
    assert override[next(iter(override))] not in result.stdout


def test_rejects_malformed_acme_email():
    result = run("deploy", {**DEPLOY, "PREPROD_ACME_EMAIL": "not-an-email"})

    assert result.returncode == 1
    assert "must be an email address" in result.stdout


def test_optional_cognito_names_only_warn():
    result = run("deploy", DEPLOY)

    assert result.returncode == 0
    assert "::warning::PREPROD_COGNITO_USER_POOL_ID is not set" in result.stdout


def test_unknown_stage_is_a_usage_error():
    assert run("prod", INFRA).returncode == 2


def test_warn_only_reports_missing_names_as_warnings_and_succeeds():
    result = run("deploy", {}, "--warn-only")

    assert result.returncode == 0
    assert "::warning::PREPROD_KUBECONFIG_DEPLOYER is not set" in result.stdout
    assert "::error::" not in result.stdout
