import importlib.util
import json
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCANNERS = ROOT / "services" / "scanners"
sys.path.insert(0, str(SCANNERS))

SPEC = importlib.util.spec_from_file_location(
    "semgrep_worker", SCANNERS / "semgrep" / "worker.py"
)
assert SPEC and SPEC.loader
worker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(worker)


def test_warn_level_entries_keep_the_scan_successful():
    summary, has_errors = worker._split_semgrep_errors(
        [
            {"level": "warn", "message": "Syntax error at line file.ts:1"},
            {"level": "warn", "message": "Timeout when running rule on three.js"},
            {"level": "warn", "message": "Out of memory"},
        ]
    )
    assert has_errors is False
    assert summary == {"count": 3, "syntax": 1, "timeouts": 1, "other": 1}
    assert worker._scan_outcome(False, has_errors, 1) == "SUCCEEDED"


def test_error_level_or_missing_level_marks_the_scan_incomplete():
    _, error_level = worker._split_semgrep_errors(
        [{"level": "error", "message": "scanner crashed"}]
    )
    _, no_level = worker._split_semgrep_errors([{"message": "unclassified"}])
    assert error_level is True
    assert no_level is True
    assert worker._scan_outcome(False, error_level, 1) == "INCOMPLETE"


def test_timeouts_and_unexpected_exit_codes_stay_failed():
    assert worker._scan_outcome(True, False, 0) == "FAILED"
    assert worker._scan_outcome(False, False, 2) == "FAILED"


def test_run_scan_attaches_warnings_to_a_successful_result(monkeypatch):
    report = json.dumps(
        {
            "results": [
                {
                    "check_id": "rules.example",
                    "path": "src/app.ts",
                    "start": {"line": 4},
                    "extra": {"message": "Example", "severity": "WARNING"},
                }
            ],
            "errors": [
                {"level": "warn", "message": "Syntax error at line broken.ts:1"},
                {"level": "warn", "message": "Timeout when running rule on three.js"},
            ],
        }
    )
    monkeypatch.setattr(
        worker, "run_process", lambda *args, **kwargs: (1, report, "", False, False)
    )
    normalized, raw = worker.run_scan({"path": "/fixtures/source"}, threading.Event())
    assert normalized["outcome"] == "SUCCEEDED"
    assert normalized["error"] is None
    assert normalized["failureCode"] is None
    assert normalized["warnings"] == {
        "count": 2,
        "syntax": 1,
        "timeouts": 1,
        "other": 0,
    }
    assert raw["errors"]


def test_run_scan_reports_errors_as_incomplete(monkeypatch):
    report = json.dumps(
        {
            "results": [],
            "errors": [{"level": "error", "message": "rule engine failed"}],
        }
    )
    monkeypatch.setattr(
        worker, "run_process", lambda *args, **kwargs: (2, report, "", False, False)
    )
    normalized, _ = worker.run_scan({"path": "/fixtures/source"}, threading.Event())
    assert normalized["outcome"] == "INCOMPLETE"
    assert normalized["failureCode"] == "SCANNER_ERRORS"
    assert "warnings" not in normalized


def test_finding_location_is_relative_to_the_scanned_source():
    checkout = "/tmp/securehub-semgrep-abc123"
    assert worker._relative_location(f"{checkout}/app/views.py", checkout) == "app/views.py"
    assert worker._relative_location(f"{checkout}/app/views.py", checkout + "/") == "app/views.py"
    assert worker._relative_location("/other/app/views.py", checkout) == "/other/app/views.py"
    assert worker._relative_location(f"{checkout}-other/x.py", checkout) == f"{checkout}-other/x.py"
