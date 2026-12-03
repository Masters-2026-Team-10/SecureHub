"""Scans boundary schemas."""

from pydantic import BaseModel, Field


class ScanIn(BaseModel):
    target_type: str = Field(pattern="^[A-Z][A-Z0-9_-]{1,31}$")
    target: str = Field(min_length=1, max_length=500)


class ScanProfileIn(BaseModel):
    scan_type: str = Field(pattern="^[A-Z][A-Z0-9_-]{1,31}$")
    name: str = Field(min_length=2, max_length=120)
    repository_id: str | None = None
    branch: str | None = Field(default=None, min_length=1, max_length=100, pattern=r"^[A-Za-z0-9._/-]+$")
    target_url: str | None = Field(default=None, max_length=500)
    frequency: str = Field(default="MANUAL", pattern="^(MANUAL|DAILY|WEEKLY|MONTHLY)$")
    schedule_hour: int = Field(default=2, ge=0, le=23)
    schedule_day: int = Field(default=1, ge=1, le=31)
    enabled: bool = True
    authorization_confirmed: bool = False


class TelegramScanIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=100)
    repository_url: str = Field(min_length=10, max_length=500)
    branch: str = Field(default="main", min_length=1, max_length=200)
