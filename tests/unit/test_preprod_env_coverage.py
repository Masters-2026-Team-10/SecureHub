"""Every .env.example setting is accounted for in the preprod deployment.

A new setting added to .env.example fails this test until it is given a
preprod value (chart config or app secret) or listed as unused with a reason.
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CHART = REPO_ROOT / "infrastructure" / "kubernetes" / "charts" / "securehub"
ENVIRONMENT = REPO_ROOT / "infrastructure" / "kubernetes" / "environments" / "preprod"

_SPEC = importlib.util.spec_from_file_location(
    "preprod_secrets", REPO_ROOT / "infrastructure" / "scripts" / "preprod_secrets.py"
)
preprod_secrets = importlib.util.module_from_spec(_SPEC)
sys.modules["preprod_secrets"] = preprod_secrets
_SPEC.loader.exec_module(preprod_secrets)

# Set by the chart for each workload, or derived from the public host name.
PER_WORKLOAD = {"SERVICE_NAME", "PUBLIC_URL"}

# Baked into the web image by workflow 09 as build arguments.
WEB_BUILD_ARGS = {"VITE_OTEL_ENABLED", "VITE_OTEL_SAMPLE_RATE"}
PUBLISH_WORKFLOW = REPO_ROOT / ".github" / "workflows" / "09-preprod-publish-images.yml"

# Not used in preprod, and why.
UNUSED_IN_PREPROD = {
    "LOCAL_DEMO_PASSWORD": "preprod signs in with Cognito, not the seeded database accounts",
    "REDIS_URL": "Redis is a future component and is not deployed",
    "S3_ENDPOINT": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_BUCKET": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_ACCESS_KEY": "MinIO/S3 evidence storage is a future component and is not deployed",
    "S3_SECRET_KEY": "MinIO/S3 evidence storage is a future component and is not deployed",
    "MINIO_ROOT_PASSWORD": "MinIO is a future component and is not deployed",
    "TELEGRAM_WEBHOOK_SECRET": "preprod runs Telegram in polling mode",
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


def chart_config_keys() -> set[str]:
    # The chart ships an empty `config`; the environment file holds the values.
    return config_keys(CHART / "values.yaml") | config_keys(ENVIRONMENT / "values-securehub.yaml")


def test_config_parser_reads_the_chart_values():
    assert {"AUTH_PROVIDER", "SECUREHUB_ENV", "OTEL_DEPLOYMENT_ENVIRONMENT"} <= chart_config_keys()


def app_secret_keys() -> set[str]:
    return (
        set(preprod_secrets.APP_SECRET_SOURCES)
        | set(preprod_secrets.OPTIONAL_APP_SECRET_SOURCES)
        | set(preprod_secrets.DERIVED_APP_SECRET_KEYS)
    )


def test_every_env_example_key_is_accounted_for():
    covered = chart_config_keys() | app_secret_keys() | PER_WORKLOAD | WEB_BUILD_ARGS | set(UNUSED_IN_PREPROD)

    missing = sorted(env_example_keys() - covered)
    assert not missing, f"Give these .env.example keys a preprod value or list them as unused: {missing}"


def test_unused_keys_are_not_also_configured():
    configured = chart_config_keys() | app_secret_keys()

    assert not set(UNUSED_IN_PREPROD) & configured


def test_secrets_never_appear_in_the_config_map():
    assert not app_secret_keys() & chart_config_keys()


def test_web_build_arguments_are_set_by_the_publish_workflow():
    workflow = PUBLISH_WORKFLOW.read_text(encoding="utf-8")

    for name in WEB_BUILD_ARGS:
        assert f'echo "{name}=' in workflow, f"{name} is not passed to the web build"
