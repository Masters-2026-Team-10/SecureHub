"""Change detection for the preprod release pipeline."""

from __future__ import annotations

import importlib.util
import shlex
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
_SPEC = importlib.util.spec_from_file_location(
    "detect_changes", REPO_ROOT / "infrastructure" / "ci" / "detect_changes.py"
)
detect_changes = importlib.util.module_from_spec(_SPEC)
sys.modules["detect_changes"] = detect_changes
_SPEC.loader.exec_module(detect_changes)

SERVICE_MAP = detect_changes.load_service_map()


@pytest.mark.parametrize(
    ("changed", "images"),
    [
        (["backend/app/application.py"], ["platform"]),
        (["backend/alembic/versions/0023_example.py"], ["platform"]),
        (["frontend/web/src/App.tsx"], ["web"]),
        (["frontend/web/nginx.conf"], ["web"]),
        (["services/scanners/runtime.py"], ["semgrep-worker", "zap-worker"]),
        (["services/scanners/scanner_telemetry.py"], ["semgrep-worker", "zap-worker"]),
        (["services/scanners/semgrep/rules/securehub/x.yml"], ["semgrep-worker"]),
        (["services/scanners/zap/worker.py"], ["zap-worker"]),
        (["frontend/web/src/App.tsx", "services/scanners/zap/worker.py"], ["web", "zap-worker"]),
    ],
)
def test_selects_only_images_built_from_changed_paths(changed, images):
    selection = detect_changes.select(changed, SERVICE_MAP)

    assert selection.images == images
    assert selection.release is True


@pytest.mark.parametrize(
    "changed",
    [
        ["docs/design-docs/architecture-diagrams/README.md"],
        ["tests/unit/test_platform.py"],
        ["frontend/web/tests/login.spec.ts"],
        ["frontend/web/README.md"],
        ["infrastructure/local/compose.yml"],
        [".github/workflows/00-securehub-ci.yml"],
        [],
    ],
)
def test_changes_outside_images_and_chart_do_not_release(changed):
    selection = detect_changes.select(changed, SERVICE_MAP)

    assert selection == detect_changes.Selection(images=[], release=False)


@pytest.mark.parametrize("environment", ["preprod", "prod"])
def test_environment_values_change_releases_without_rebuilding_images(environment):
    selection = detect_changes.select(
        [f"infrastructure/kubernetes/environments/{environment}/values-securehub.yaml"], SERVICE_MAP
    )

    assert selection == detect_changes.Selection(images=[], release=True)


def test_unknown_base_selects_every_image():
    selection = detect_changes.select(None, SERVICE_MAP)

    assert selection.images == sorted(SERVICE_MAP["images"])
    assert selection.release is True


def test_prefix_pattern_does_not_match_sibling_directory():
    assert detect_changes.path_matches("backend/main.py", "backend/**")
    assert not detect_changes.path_matches("backend-tools/main.py", "backend/**")


def test_matrix_carries_build_context_and_dockerfile():
    selection = detect_changes.Selection(images=["web"], release=True)

    assert detect_changes.build_matrix(selection, SERVICE_MAP) == [
        {"image": "web", "context": "frontend/web", "dockerfile": "frontend/web/Dockerfile"}
    ]


def _copy_sources(dockerfile: Path) -> list[str]:
    sources = []
    for line in dockerfile.read_text(encoding="utf-8").splitlines():
        if line.split(maxsplit=1)[:1] not in (["COPY"], ["ADD"]):
            continue
        tokens = shlex.split(line.strip(), comments=True)
        args = [token for token in tokens[1:] if not token.startswith("--")]
        if any(token.startswith("--from") for token in tokens[1:]):
            continue
        sources.extend(source.rstrip("/") for source in args[:-1])
    return sources


@pytest.mark.parametrize("name", sorted(SERVICE_MAP["images"]))
def test_every_dockerfile_input_is_covered_by_its_image_paths(name):
    image = SERVICE_MAP["images"][name]
    dockerfile = REPO_ROOT / image["dockerfile"]
    patterns = image["paths"]

    assert dockerfile.is_file()
    assert any(detect_changes.path_matches(image["dockerfile"], p) for p in patterns)
    for source in _copy_sources(dockerfile):
        repo_path = str(Path(image["context"]) / source).removeprefix("./")
        covered = (REPO_ROOT / repo_path).is_dir() and any(
            detect_changes.path_matches(f"{repo_path}/any", p) for p in patterns
        )
        covered = covered or any(detect_changes.path_matches(repo_path, p) for p in patterns)
        assert covered, f"{name}: Dockerfile input {repo_path} is not in service-map.json paths"


def test_cli_diffs_git_range_and_writes_github_outputs(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()

    def git(*args):
        subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True)

    git("init", "-q")
    git("config", "user.email", "ci@example.invalid")
    git("config", "user.name", "ci")
    (repo / "README.md").write_text("x", encoding="utf-8")
    git("add", ".")
    git("commit", "-qm", "base")
    git("tag", "deployed/preprod")
    (repo / "frontend" / "web" / "src").mkdir(parents=True)
    (repo / "frontend" / "web" / "src" / "App.tsx").write_text("x", encoding="utf-8")
    git("add", ".")
    git("commit", "-qm", "web change")

    output = tmp_path / "github_output"
    monkeypatch.chdir(repo)
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))

    assert detect_changes.main(["--base", "deployed/preprod", "--head", "HEAD"]) == 0

    lines = output.read_text(encoding="utf-8").splitlines()
    assert 'images=["web"]' in lines
    assert "release=true" in lines


def test_cli_selects_every_image_when_base_ref_is_missing(tmp_path, monkeypatch):
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    monkeypatch.chdir(repo)
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)

    assert detect_changes.changed_files("deployed/preprod", "HEAD") is None
