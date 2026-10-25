"""AI analysis boundary schemas."""

from pydantic import BaseModel, Field


class ChatIn(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    finding_id: str | None = None
    conversation_id: str | None = None


class AnalysisIn(BaseModel):
    finding_id: str | None = None


class AISettingsIn(BaseModel):
    provider: str = Field(pattern="^(ollama|cloudflare|groq|demo)$")


class TelegramChatIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=100)
    question: str = Field(min_length=2, max_length=2000)
    context: dict = Field(default_factory=dict)
