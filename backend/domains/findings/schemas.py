"""Findings boundary schemas."""

from pydantic import BaseModel, Field


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class FindingUpdateIn(BaseModel):
    review_state: str | None = Field(default=None, pattern="^(NEEDS_REVIEW|TO_FIX|ACCEPTED)$")
    assignee: str | None = Field(default=None, max_length=320)
