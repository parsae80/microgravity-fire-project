from __future__ import annotations

from typing import Any, TypedDict


class WorkflowState(TypedDict, total=False):
    question: str
    conversation_id: str
    history: list[dict[str, str]]
    intent: str
    selected_tools: list[str]
    agent_result: dict[str, Any]
    answer: str
    error: str
    tool_results: list[dict[str, Any]]
    retrieved_evidence: list[dict[str, Any]]
    verification: dict[str, Any]
    final_response: str
    errors: list[str]
    execution: dict[str, Any]
