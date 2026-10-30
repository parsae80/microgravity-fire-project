from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field

from ai_engine.schemas.evidence import EvidenceRecord, VerificationResult


class AgentRequest(BaseModel):
    question: str = Field(min_length=3, max_length=4000)
    conversation_id: str | None = None
    history: list[dict[str, str]] = Field(default_factory=list)
    metadata_filters: dict[str, Any] | None = None


class ToolEvent(BaseModel):
    tool: str
    status: str
    input: dict[str, Any] = Field(default_factory=dict)
    output: dict[str, Any] = Field(default_factory=dict)
    error: str | None = None


class AgentResponse(BaseModel):
    conversation_id: str
    answer: str
    intent: str
    evidence: list[EvidenceRecord] = Field(default_factory=list)
    verification: VerificationResult
    tool_events: list[ToolEvent] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class AgentState(BaseModel):
    conversation_id: str
    question: str
    history: list[dict[str, str]] = Field(default_factory=list)
    intent: str = "general_science"
    selected_tools: list[str] = Field(default_factory=list)
    tool_results: list[dict[str, Any]] = Field(default_factory=list)
    retrieved_evidence: list[EvidenceRecord] = Field(default_factory=list)
    verification: VerificationResult | None = None
    final_response: str | None = None
    errors: list[str] = Field(default_factory=list)
    execution: dict[str, Any] = Field(default_factory=dict)
