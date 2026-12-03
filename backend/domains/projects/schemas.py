"""Projects boundary schemas."""

from pydantic import BaseModel, Field


class InviteIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role: str = Field(pattern="^(OWNER|EDITOR|VIEWER)$")


class ProjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class RepositoryIn(BaseModel):
    # Optional for compatibility with older clients; the service derives the
    # stored repository name from the validated clone URL.
    name: str | None = Field(default=None, min_length=1, max_length=120)
    clone_url: str = Field(min_length=10, max_length=500)
    default_branch: str = Field(default="main", min_length=1, max_length=100)


class RepositoryBranchIn(BaseModel):
    default_branch: str = Field(min_length=1, max_length=100)


class RoleIn(BaseModel):
    role: str = Field(pattern="^(OWNER|EDITOR|VIEWER)$")
