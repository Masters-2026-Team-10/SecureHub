"""Authentication boundary schemas."""

from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=200)


class CognitoSessionIn(BaseModel):
    id_token: str = Field(alias="idToken", min_length=20, max_length=8192)


class PasswordChangeIn(BaseModel):
    current_password: str = Field(alias="currentPassword", min_length=8, max_length=200)
    new_password: str = Field(alias="newPassword", min_length=8, max_length=200)
