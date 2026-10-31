from __future__ import annotations

from pydantic import BaseModel, Field


class EvidenceRecord(BaseModel):
    text: str
    source_id: str
    source_title: str
    section: str | None = None
    score: float | None = None
    provenance: dict[str, str] = Field(default_factory=dict)
    is_mock: bool = False


class RetrievalResult(BaseModel):
    query: str
    records: list[EvidenceRecord] = Field(default_factory=list)
    insufficient_evidence: bool = False
    errors: list[str] = Field(default_factory=list)


class VerificationResult(BaseModel):
    passed: bool
    status: str
    checked_claims: int = 0
    unsupported_claims: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
