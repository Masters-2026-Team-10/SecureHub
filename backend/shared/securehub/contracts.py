"""Typed contracts for normalized scanner and provider results."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

Outcome = Literal["SUCCEEDED", "INCOMPLETE", "FAILED", "CANCELLED"]


@dataclass(frozen=True, slots=True)
class ScannerFinding:
    rule_id: str
    title: str
    severity: str
    location: str | None = None
    evidence: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class ScannerResult:
    outcome: Outcome
    scanner: str
    parser_version: str
    findings: tuple[ScannerFinding, ...]
    error: str | None = None


class ScannerClient(Protocol):
    def run(self, job: dict[str, Any]) -> ScannerResult: ...


class AIProvider(Protocol):
    def analyze(self, items: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any], str]: ...

    def chat(self, messages: list[dict[str, str]], context: dict[str, Any]) -> tuple[str, dict[str, Any], str]: ...
