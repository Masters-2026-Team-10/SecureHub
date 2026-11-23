import copy
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("grafana_provision", ROOT / "scripts" / "grafana_provision.py")
assert SPEC and SPEC.loader
provision = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(provision)


@pytest.fixture
def committed():
    return provision.load_dashboards(), provision.load_alert_group()


def test_committed_dashboards_and_alerts_are_valid(committed):
    dashboards, group = committed
    assert provision.check(dashboards, group) == []
    assert {board["uid"] for board in dashboards} == {
        "securehub-api", "securehub-scans", "securehub-queues", "securehub-frontend", "securehub-infra",
    }
    assert len(group["rules"]) == 7


def test_check_rejects_hard_coded_datasources_and_unfiltered_alerts(committed):
    dashboards, group = copy.deepcopy(committed)
    dashboards[0]["panels"][1]["datasource"] = {"type": "prometheus", "uid": "abc123"}
    group["rules"][0]["data"][0]["model"]["expr"] = "sum(up)"
    group["rules"][1]["data"][0]["datasourceUid"] = "abc123"
    problems = provision.check(dashboards, group)
    assert any("hard-codes datasource uid 'abc123'" in problem for problem in problems)
    assert any("must filter on" in problem for problem in problems)
    assert any("placeholder" in problem for problem in problems)


def test_check_rejects_duplicate_uids(committed):
    dashboards, group = copy.deepcopy(committed)
    group["rules"][1]["uid"] = group["rules"][0]["uid"]
    assert any("duplicate uid" in problem for problem in provision.check(dashboards, group))


class FakeGrafana:
    """Records API calls and answers like Grafana for an Editor service account."""

    def __init__(self, folder_exists=False):
        self.calls = []
        self.folder_exists = folder_exists

    def __call__(self, method, path, body=None):
        self.calls.append((method, path, body))
        if path == "/api/folders/securehub":
            return (200, {}) if self.folder_exists else (403, {"message": "access denied"})
        if path == "/api/folders":
            return 200, {"uid": "securehub"}
        if path.startswith("/api/datasources/name/"):
            return 200, {"uid": "prom-uid"}
        if path == "/api/dashboards/db":
            return 200, {"status": "success", "version": 2}
        if path.startswith("/api/v1/provisioning/folder/securehub/rule-groups/"):
            return 200, body
        return 404, {"message": "unexpected"}


def test_apply_creates_folder_after_403_and_renders_the_datasource(committed):
    dashboards, group = committed
    grafana = FakeGrafana()
    provision.apply(grafana, dashboards, group, "grafanacloud-test-prom", "abc")

    paths = [(method, path) for method, path, _ in grafana.calls]
    assert ("POST", "/api/folders") in paths
    saved = [body for method, path, body in grafana.calls if path == "/api/dashboards/db"]
    assert len(saved) == 5 and all(body["overwrite"] and body["folderUid"] == "securehub" for body in saved)
    _, _, rule_group = grafana.calls[-1]
    assert "${PROMETHEUS_UID}" not in str(rule_group)
    assert all(rule["folderUID"] == "securehub" and rule["ruleGroup"] == "securehub" for rule in rule_group["rules"])


def test_apply_skips_folder_creation_when_it_exists(committed):
    grafana = FakeGrafana(folder_exists=True)
    provision.apply(grafana, *committed, "grafanacloud-test-prom", "abc")
    assert ("POST", "/api/folders") not in [(method, path) for method, path, _ in grafana.calls]


def test_apply_stops_on_api_errors(committed):
    def failing(method, path, body=None):
        if path == "/api/dashboards/db":
            return 401, {"message": "invalid token"}
        return FakeGrafana(folder_exists=True)(method, path, body)

    with pytest.raises(RuntimeError, match="HTTP 401"):
        provision.apply(failing, *committed, "grafanacloud-test-prom", "abc")


def test_apply_without_token_exits_cleanly(monkeypatch, capsys):
    monkeypatch.delenv("GRAFANA_SA_TOKEN", raising=False)
    assert provision.main(["--apply"]) == 2
    assert "GRAFANA_SA_TOKEN is not set" in capsys.readouterr().err
