from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, StringConstraints, field_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*")
    @classmethod
    def reject_null_bytes(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("Invalid text")
        return value


class Credentials(Input):
    email: EmailStr
    password: SecretStr = Field(min_length=10, max_length=128)


class CodeRequest(Input):
    email: EmailStr
    purpose: Literal["register", "reset"]


class Reset(Credentials):
    code: str = Field(pattern=r"^[0-9]{8}$")


class PasswordChange(Input):
    current_password: SecretStr = Field(min_length=10, max_length=128)
    password: SecretStr = Field(min_length=10, max_length=128)


class Registration(Reset):
    name: Name


class EditProfile(Input):
    name: Name
    bio: str = Field(max_length=300)


class Profile(BaseModel):
    id: int
    name: str
    bio: str
    avatar_version: UUID | None = None


class Person(Profile):
    relation: Literal["none", "incoming", "outgoing", "friend"]


class Session(BaseModel):
    token: str
    expires_at: datetime
    user: Profile


class Message(BaseModel):
    id: int
    text: str
    author: Profile
    created_at: datetime


class Post(Message):
    has_photo: bool
    liked: bool
    likes: int
    comments: int


class NewComment(Input):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    request_id: UUID


class Error(BaseModel):
    detail: str
