"""Every .env.example setting is accounted for in each Kubernetes environment.

A new setting added to .env.example fails this test until each environment
gives it a value (chart config or app secret) or it is listed as unused with a
reason.
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
CHART = REPO_ROOT / "infrastructure" / "kubernetes" / "charts" / "securehub"
ENVIRONMENTS = sorted(path for path in (REPO_ROOT / "infrastructure" / "kubernetes" / "environments").iterdir() if path.is_dir())

_SPEC = importlib.util.spec_from_file_location(
    "render_secrets", REPO_ROOT / "infrastructure" / "scripts" / "render_secrets.py"
)
render_secrets = importlib.util.module_from_spec(_SPEC)
sys.modules["render_secrets"] = render_secrets
_SPEC.loader.exec_module(render_secrets)

# Set by the chart for each workload, or derived from the public host name.
PER_WORKLOAD = {"SERVICE_NAME", "PUBLIC_URL"}

# Baked into the web image by workflow 09 as build arguments.
WEB_BUILD_ARGS = {"VITE_OTEL_ENABLED", "VITE_OTEL_SAMPLE_RATE"}
PUBLISH_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "09-publish-images.yml"

# Not used in the Kubernetes environments, and why.
UNUSED = {
    "LOCAL_DEMO_PASSWORD": "Kubernetes environments sign in with Cognito, not the seeded database accounts",
    "REDIS_URL": "Redis is a future component and is not deployed",
    "S3_ENDPOINT": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_BUCKET": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_ACCESS_KEY": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_SECRET_KEY": "MinIO/S3 evidence storage is a future component and is not deployed",
    "MINIO_ROOT_PASSWORD": "MinIO is a future component and is not deployed",
    "TELEGRAM_WEBHOOK_SECRET": "Telegram runs in polling mode",
    "GRAFANA_CLOUD_OTLP_TOKEN": "only the collector uses it, from the separate grafana-cloud Secret",
}


def env_example_keys() -> set[str]:
    keys = set()
    for line in (REPO_ROOT / ".env.example").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            keys.add(line.split("=", 1)[0])
    return keys


def config_keys(values_file: Path) -> set[str]:
    """Keys of the top-level `config:` map (two-space indented, no PyYAML needed)."""
    keys: set[str] = set()
    in_config = False
    for line in values_file.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line.startswith(" "):
            in_config = line.rstrip() == "config:"
            continue
        match = re.match(r"^  ([A-Z][A-Z0-9_]*):", line)
        if in_config and match:
            keys.add(match.group(1))
    return keys


def chart_config_keys(environment: Path) -> set[str]:
    # The chart ships an empty `config`; the environment file holds the values.
    return config_keys(CHART / "values.yaml") | config_keys(environment / "values-securehub.yaml")


def app_secret_keys() -> set[str]:
    return (
        set(render_secrets.APP_SECRET_SOURCES)
        | set(render_secrets.OPTIONAL_APP_SECRET_SOURCES)
        | set(render_secrets.DERIVED_APP_SECRET_KEYS)
    )


def test_at_least_one_environment_exists():
    assert [path.name for path in ENVIRONMENTS], "no folder under infrastructure/kubernetes/environments"


@pytest.mark.parametrize("environment", ENVIRONMENTS, ids=lambda path: path.name)
def test_config_parser_reads_the_environment_values(environment):
    assert {"AUTH_PROVIDER", "SECUREHUB_ENV", "OTEL_DEPLOYMENT_ENVIRONMENT"} <= chart_config_keys(environment)


@pytest.mark.parametrize("environment", ENVIRONMENTS, ids=lambda path: path.name)
def test_every_env_example_key_is_accounted_for(environment):
    covered = chart_config_keys(environment) | app_secret_keys() | PER_WORKLOAD | WEB_BUILD_ARGS | set(UNUSED)

    missing = sorted(env_example_keys() - covered)
    assert not missing, f"{environment.name}: give these .env.example keys a value or list them as unused: {missing}"


@pytest.mark.parametrize("environment", ENVIRONMENTS, ids=lambda path: path.name)
def test_unused_keys_are_not_also_configured(environment):
    assert not set(UNUSED) & (chart_config_keys(environment) | app_secret_keys())


@pytest.mark.parametrize("environment", ENVIRONMENTS, ids=lambda path: path.name)
def test_secrets_never_appear_in_the_config_map(environment):
    assert not app_secret_keys() & chart_config_keys(environment)


@pytest.mark.parametrize("environment", ENVIRONMENTS, ids=lambda path: path.name)
def test_environment_names_itself(environment):
    values = (environment / "values-securehub.yaml").read_text(encoding="utf-8")

    assert f"SECUREHUB_ENV: {environment.name}" in values
    assert f"OTEL_DEPLOYMENT_ENVIRONMENT: {environment.name}" in values


def test_web_build_arguments_are_set_by_the_publish_workflow():
    workflow = PUBLISH_WORKFLOW.read_text(encoding="utf-8")

    for name in WEB_BUILD_ARGS:
        assert f'echo "{name}=' in workflow, f"{name} is not passed to the web build"
