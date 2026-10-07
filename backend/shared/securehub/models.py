"""HTTP boundary models shared by the domain route modules."""

from pydantic import BaseModel, Field


class ScanIn(BaseModel):
    target_type: str = Field(pattern="^[A-Z][A-Z0-9_-]{1,31}$")
    target: str = Field(min_length=1, max_length=500)


class ScanProfileIn(BaseModel):
    scan_type: str = Field(pattern="^[A-Z][A-Z0-9_-]{1,31}$")
    name: str = Field(min_length=2, max_length=120)
    repository_id: str | None = None
    target_url: str | None = Field(default=None, max_length=500)
    frequency: str = Field(default="MANUAL", pattern="^(MANUAL|DAILY|WEEKLY|MONTHLY)$")
    schedule_hour: int = Field(default=2, ge=0, le=23)
    schedule_day: int = Field(default=1, ge=1, le=31)
    enabled: bool = True
    authorization_confirmed: bool = False


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ChatIn(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    finding_id: str | None = None
    conversation_id: str | None = None


class AnalysisIn(BaseModel):
    finding_id: str | None = None


class InviteIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    role: str = Field(pattern="^(OWNER|EDITOR|VIEWER)$")


class PreferenceIn(BaseModel):
    in_app: bool = True
    telegram: bool = False
    scan_completed: bool = True
    high_findings: bool = True


class ProjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class RepositoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    clone_url: str = Field(min_length=10, max_length=500)
    default_branch: str = Field(default="main", min_length=1, max_length=100)


class RoleIn(BaseModel):
    role: str = Field(pattern="^(OWNER|EDITOR|VIEWER)$")


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=200)


class SecurityDocumentIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    url: str = Field(min_length=12, max_length=1000)


class FindingUpdateIn(BaseModel):
    review_state: str | None = Field(default=None, pattern="^(NEEDS_REVIEW|TO_FIX|ACCEPTED)$")
    assignee: str | None = Field(default=None, max_length=320)


class TelegramUpdate(BaseModel):
    update_id: int | None = None
    message: dict | None = None


class TelegramScanIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=100)
    repository_url: str = Field(min_length=10, max_length=500)
    branch: str = Field(default="main", min_length=1, max_length=200)


class TelegramChatIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=100)
    question: str = Field(min_length=2, max_length=2000)
    context: dict = Field(default_factory=dict)


class AISettingsIn(BaseModel):
    provider: str = Field(pattern="^(ollama|cloudflare|groq|demo)$")


class AIGuardrailsIn(BaseModel):
    allow_hosted_ai: bool = True
    redact_secrets: bool = True
    require_human_review: bool = True
    max_findings: int = Field(default=50, ge=1, le=100)
    redact_pii: bool = True
    max_reference_chars: int = Field(default=3000, ge=500, le=10000)
    min_confidence: float = Field(default=0.6, ge=0, le=1)
    monthly_token_budget: int = Field(default=100000, ge=1000, le=10000000)
    allowed_providers: list[str] = ["ollama", "cloudflare", "groq", "demo"]
