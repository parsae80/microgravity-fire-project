from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ModelFamily = Literal["droplet", "flow_duct", "gaseous", "spacecraft_scale", "oxygen_fed"]


class PredictRequest(BaseModel):
    family: ModelFamily
    inputs: dict[str, float | str | None] = Field(default_factory=dict)
    habitat: str | None = None


class BriefRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    investigation_id: str | None = None


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=6000)


class AgentRequest(BaseModel):
    task: str = Field(min_length=1, max_length=2000)
    habitat: str = "moon_base"
    family: ModelFamily | None = None
    inputs: dict[str, float | str | None] | None = None
    history: list[ChatTurn] = Field(default_factory=list, max_length=12)
    style: Literal["brief", "chat"] = "brief"
