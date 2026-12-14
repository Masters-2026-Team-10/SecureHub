"""Semgrep CI scans first-party code only; .semgrepignore keeps tooling out."""

from __future__ import annotations

from pathlib import Path

import pytest

IGNORE_FILE = Path(__file__).resolve().parents[2] / ".semgrepignore"

# APM deploys the same skill trees per agent front-end and writes lockfiles at
# the repository root; none of it is product code. Re-including any of these
# silently pushes Stage 5 back over its CI budget.
REQUIRED_PATTERNS = [
    "/.agents/",
    "/.apm/",
    "/.claude/",
    "/.codex/",
    "/.cursor/",
    "/.kiro/",
    "/apm.yml",
    "/apm.lock.yaml",
    "/docs/",
    "/openspec/",
    "*.md",
    "/package-lock.json",
    "/frontend/web/package-lock.json",
    "/fixtures/",
]

# The scan must keep covering the product: a too-broad pattern would hide
# real findings behind a green pipeline.
PRODUCT_PATTERNS = ["/backend/", "/services/", "/frontend/web/", "/tests/", "/infrastructure/"]


def ignore_lines() -> set[str]:
    assert IGNORE_FILE.is_file(), "Stage 5 runs `semgrep ci` without a .semgrepignore at the repository root"
    return {line.strip() for line in IGNORE_FILE.read_text(encoding="utf-8").splitlines()}


def test_semgrepignore_exists():
    assert IGNORE_FILE.is_file()


@pytest.mark.parametrize("pattern", REQUIRED_PATTERNS)
def test_semgrepignore_excludes_tooling_documentation_and_generated_files(pattern):
    assert pattern in ignore_lines(), f".semgrepignore must exclude {pattern}"


@pytest.mark.parametrize("pattern", PRODUCT_PATTERNS)
def test_semgrepignore_keeps_first_party_code_in_the_scan(pattern):
    assert pattern not in ignore_lines(), f".semgrepignore must not exclude product code ({pattern})"