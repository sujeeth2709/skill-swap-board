from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .config import CATEGORIES


class _Base(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class RegisterIn(_Base):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    bio: str = Field(default="", max_length=300)


class LoginIn(_Base):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class PostIn(_Base):
    title: str = Field(min_length=3, max_length=120)
    offering: str = Field(min_length=2, max_length=80)
    seeking: str = Field(min_length=2, max_length=80)
    category: str
    description: str = Field(default="", max_length=1000)
    mode: Literal["online", "in-person", "either"] = "either"
    availability: str = Field(default="", max_length=120)

    @field_validator("category")
    @classmethod
    def category_must_exist(cls, v: str) -> str:
        if v not in CATEGORIES:
            raise ValueError("Pick one of the listed categories")
        return v


class PostUpdate(PostIn):
    status: Literal["open", "closed"] = "open"


class RequestIn(_Base):
    message: str = Field(min_length=3, max_length=500)


class RequestUpdate(_Base):
    message: Optional[str] = Field(default=None, min_length=3, max_length=500)
    status: Optional[Literal["accepted", "declined"]] = None
