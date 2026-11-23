#!/usr/bin/env python3
"""Validate and apply SecureHub's Grafana dashboards and alert rules.

``--check`` validates the JSON offline (CI on pull requests). ``--apply``
creates or updates the folder, dashboards and alert rule group in Grafana
through its HTTP API (CI after a merge to master).

Environment for ``--apply``:
  GRAFANA_SA_TOKEN   service-account token (Editor); never printed
  GRAFANA_URL        defaults to the team stack
  GRAFANA_PROMETHEUS_DATASOURCE  Prometheus datasource name used by alerts
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1] / "infrastructure" / "observability" / "grafana"
DEFAULT_URL = "https://hopefulchair3342.grafana.net"
DEFAULT_PROMETHEUS = "grafanacloud-hopefulchair3342-prom"
FOLDER = {"uid": "securehub", "title": "SecureHub"}
PROMETHEUS_PLACEHOLDER = "${PROMETHEUS_UID}"
# Dashboards select datasources through template variables, never fixed UIDs.
ALLOWED_DASHBOARD_DATASOURCES = {"${datasource}", "${logs}", "-- Grafana --"}
PRODUCTION_FILTER = 'deployment_environment="production"'

Request = Callable[[str, str, Any], tuple[int, Any]]


def load_dashboards(root: Path = ROOT) -> list[dict[str, Any]]:
    return [json.loads(path.read_text()) for path in sorted((root / "dashboards").glob("*.json"))]


def load_alert_group(root: Path = ROOT) -> dict[str, Any]:
    return json.loads((root / "alerts" / "securehub-alerts.json").read_text())


def _datasource_uids(node: Any) -> list[str]:
    found: list[str] = []
    if isinstance(node, dict):
        source = node.get("datasource")
        if isinstance(source, dict) and "uid" in source:
            found.append(str(source["uid"]))
        for value in node.values():
            found.extend(_datasource_uids(value))
    elif isinstance(node, list):
        for value in node:
            found.extend(_datasource_uids(value))
    return found


def check(dashboards: list[dict[str, Any]], group: dict[str, Any]) -> list[str]:
    """Return a list of problems; an empty list means the files are valid."""

    problems: list[str] = []
    uids: set[str] = set()
    for board in dashboards:
        uid = board.get("uid", "")
        if not re.fullmatch(r"[a-z0-9-]{1,40}", uid):
            problems.append(f"dashboard {board.get('title')!r} has an invalid uid {uid!r}")
        if uid in uids:
            problems.append(f"duplicate uid {uid}")
        uids.add(uid)
        if not board.get("title") or not board.get("panels"):
            problems.append(f"dashboard {uid} needs a title and panels")
        if board.get("id") not in (None,):
            problems.append(f"dashboard {uid} must not pin a numeric id")
        for source in _datasource_uids(board):
            if source not in ALLOWED_DASHBOARD_DATASOURCES:
                problems.append(f"dashboard {uid} hard-codes datasource uid {source!r}")
        panel_ids = [panel.get("id") for panel in board.get("panels", [])]
        if len(panel_ids) != len(set(panel_ids)):
            problems.append(f"dashboard {uid} has duplicate panel ids")

    if group.get("folderUid") != FOLDER["uid"] or not group.get("title"):
        problems.append("alert group must have a title and folderUid 'securehub'")
    if not isinstance(group.get("interval"), int) or group["interval"] < 60:
        problems.append("alert group interval must be an integer of at least 60 seconds")
    for rule in group.get("rules", []):
        uid = rule.get("uid", "")
        for field in ("uid", "title", "condition", "for", "data", "noDataState", "execErrState"):
            if not rule.get(field):
                problems.append(f"alert {uid or '?'} is missing {field}")
        if uid in uids:
            problems.append(f"duplicate uid {uid}")
        uids.add(uid)
        refs = {item.get("refId") for item in rule.get("data", [])}
        if rule.get("condition") not in refs:
            problems.append(f"alert {uid} condition does not name one of its queries")
        queries = [item for item in rule.get("data", []) if item.get("datasourceUid") != "__expr__"]
        for item in queries:
            if item.get("datasourceUid") != PROMETHEUS_PLACEHOLDER:
                problems.append(f"alert {uid} must use the {PROMETHEUS_PLACEHOLDER} placeholder")
            if PRODUCTION_FILTER not in item.get("model", {}).get("expr", ""):
                problems.append(f"alert {uid} must filter on {PRODUCTION_FILTER}")
    return problems


def http_request(base_url: str, token: str) -> Request:
    def send(method: str, path: str, body: Any = None) -> tuple[int, Any]:
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            base_url.rstrip("/") + path,
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                # Keep provisioned rules editable in the Grafana UI.
                "X-Disable-Provenance": "true",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read()
                return response.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            raw = error.read()
            try:
                return error.code, json.loads(raw) if raw else None
            except ValueError:
                return error.code, raw.decode(errors="replace")[:300]

    return send


def _require(status: int, payload: Any, action: str) -> Any:
    if status >= 300:
        raise RuntimeError(f"{action} failed with HTTP {status}: {payload}")
    return payload


def prometheus_uid(send: Request, name: str) -> str:
    status, payload = send("GET", "/api/datasources/name/" + urllib.parse.quote(name))
    if status == 200:
        return payload["uid"]
    status, payload = send("GET", "/api/datasources")
    _require(status, payload, "listing datasources")
    candidates = [item for item in payload if item.get("type") == "prometheus"]
    default = [item for item in candidates if item.get("isDefault")] or candidates
    if not default:
        raise RuntimeError(f"no Prometheus datasource named {name!r} or marked default")
    return default[0]["uid"]


def ensure_folder(send: Request) -> None:
    status, _ = send("GET", f"/api/folders/{FOLDER['uid']}")
    if status == 200:
        return
    # Grafana answers 403 rather than 404 for a folder an Editor cannot see yet.
    status, payload = send("POST", "/api/folders", FOLDER)
    if status in (409, 412):
        return
    _require(status, payload, "creating the SecureHub folder")
    print(f"created folder {FOLDER['title']}")


def apply(send: Request, dashboards: list[dict[str, Any]], group: dict[str, Any], datasource: str, revision: str) -> None:
    ensure_folder(send)
    for board in dashboards:
        payload = {"dashboard": {**board, "id": None}, "folderUid": FOLDER["uid"], "overwrite": True,
                   "message": f"Provisioned from {revision}"}
        result = _require(*send("POST", "/api/dashboards/db", payload), f"saving dashboard {board['uid']}")
        print(f"dashboard {board['uid']}: {result.get('status', 'saved')} (version {result.get('version')})")

    uid = prometheus_uid(send, datasource)
    rendered = json.loads(json.dumps(group).replace(PROMETHEUS_PLACEHOLDER, uid))
    for rule in rendered["rules"]:
        rule.update({"folderUID": FOLDER["uid"], "ruleGroup": rendered["title"]})
    path = f"/api/v1/provisioning/folder/{FOLDER['uid']}/rule-groups/{urllib.parse.quote(rendered['title'])}"
    # PUT on the whole group creates or replaces it, so removed rules disappear too.
    _require(*send("PUT", path, rendered), "saving the alert rule group")
    print(f"alert group {rendered['title']}: {len(rendered['rules'])} rules saved")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="validate the JSON offline")
    mode.add_argument("--apply", action="store_true", help="create or update objects in Grafana")
    args = parser.parse_args(argv)

    dashboards, group = load_dashboards(), load_alert_group()
    problems = check(dashboards, group)
    for problem in problems:
        print(f"invalid: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"valid: {len(dashboards)} dashboards, {len(group['rules'])} alert rules")
    if args.check:
        return 0

    token = os.environ.get("GRAFANA_SA_TOKEN", "").strip()
    if not token:
        print("GRAFANA_SA_TOKEN is not set", file=sys.stderr)
        return 2
    send = http_request(os.environ.get("GRAFANA_URL", DEFAULT_URL), token)
    apply(send, dashboards, group, os.environ.get("GRAFANA_PROMETHEUS_DATASOURCE", DEFAULT_PROMETHEUS),
          os.environ.get("GITHUB_SHA", "local")[:12])
    return 0


if __name__ == "__main__":
    sys.exit(main())
