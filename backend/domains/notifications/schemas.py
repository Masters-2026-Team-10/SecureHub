"""Notifications boundary schemas."""

from pydantic import BaseModel, Field


class PreferenceIn(BaseModel):
    in_app: bool = True
    telegram: bool = False
    scan_completed: bool = True
    high_findings: bool = True
