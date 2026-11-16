from __future__ import annotations

import json
import re
import asyncio
import inspect
from typing import Any

from pydantic import BaseModel, Field

from ai_engine.rag.interface import MockScientificRetriever, ScientificRetriever
from ai_engine.schemas.evidence import EvidenceRecord, VerificationResult

FILTER_HELP = ("metadata_filters keys: investigation_id, fuel_name, oxygen_location, min_/max_ + a numeric column "
               "(x_o2, x_co2, x_he, pressure_kpa, flow_cm_s, d0_mm, k_mm2_s, spread_rate_mm_s), outcome_burned (0/1), "
               "outcome_extinguished (0/1). Example: {\"investigation_id\": \"FLEX\", \"min_x_co2\": 0.01}. "
               "Gas amounts are mole fractions (30% = 0.30); pressure is kPa.")

TOOL_TIMEOUT_SECONDS = 15


async def _bounded_call(fn: Any, **kwargs: Any) -> Any:
    if inspect.iscoroutinefunction(fn):
        return await asyncio.wait_for(fn(**kwargs), timeout=TOOL_TIMEOUT_SECONDS)
    return await asyncio.wait_for(asyncio.to_thread(fn, **kwargs), timeout=TOOL_TIMEOUT_SECONDS)


class SearchArgs(BaseModel):
    query: str = Field(min_length=3, description="Natural-language scientific query")
    limit: int = Field(default=5, ge=1, description="Maximum results to return; values above 10 are capped")


MAX_DOCUMENT_RESULTS = 4


class DocumentSearchArgs(BaseModel):
    query: str = Field(min_length=3, description="Natural-language scientific query")
    limit: int = Field(default=MAX_DOCUMENT_RESULTS, ge=1,
                       description=f"Top-k passages to return; values above {MAX_DOCUMENT_RESULTS} are capped")


class FilteredSearchArgs(SearchArgs):
    metadata_filters: dict[str, Any] | None = Field(default=None, description="Optional exact metadata filters")


class ComparisonArgs(BaseModel):
    investigation_a: str = Field(description="First investigation identifier")
    investigation_b: str = Field(description="Second investigation identifier")


class AnalysisArgs(BaseModel):
    question: str = Field(min_length=3, description="Question to assess with available deterministic data services")
    evidence: list[dict[str, Any]] = Field(default_factory=list, description="Evidence records returned by other tools")


class VerificationArgs(BaseModel):
    claim: str = Field(min_length=3, description="Dataset-specific factual or numerical claim to check")
    evidence: list[dict[str, Any]] = Field(default_factory=list, description="Structured evidence records or tool outputs")


def verify_claim(claim: str, evidence: list[dict[str, Any]]) -> VerificationResult:
    serialized = json.dumps(evidence, ensure_ascii=False).lower()
    refs = any(any(k in item for k in ("source_id", "source", "investigation_id", "test_id")) for item in evidence)
    numbers = re.findall(r"(?<![\w.])\d+(?:\.\d+)?", claim)
    unsupported = [n for n in numbers if n not in serialized]
    if not refs:
        return VerificationResult(passed=False, status="insufficient_evidence", checked_claims=1,
                                 unsupported_claims=[claim], notes=["No source identifier was provided."])
    if unsupported:
        return VerificationResult(passed=False, status="unsupported", checked_claims=1,
                                 unsupported_claims=[claim], notes=["Claim contains numeric values not found in supplied evidence."])
    return VerificationResult(passed=True, status="supported_by_supplied_text", checked_claims=1,
                              notes=["Deterministic string-level check only; this does not establish scientific correctness."])


def build_tool_registry(retriever: ScientificRetriever | None = None, services: dict[str, Any] | None = None) -> list[Any]:
    """Build LangChain tools. Missing data services return explicit mock/unavailable results."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as exc:
        raise RuntimeError("Install the AI dependencies in backend/requirements.txt to build agent tools.") from exc

    retriever = retriever or MockScientificRetriever()
    services = services or {}

    async def search_documents(query: str, limit: int = MAX_DOCUMENT_RESULTS,
                               metadata_filters: dict[str, Any] | None = None) -> tuple[str, dict[str, Any]]:
        limit = min(max(limit, 1), MAX_DOCUMENT_RESULTS)
        result = await asyncio.wait_for(retriever.aretrieve(query, metadata_filters, limit), timeout=TOOL_TIMEOUT_SECONDS)
        full = result.model_dump(mode="json")
        # The model sees only text, file and section; the full result (URL, provenance) is kept as
        # the tool artifact for verification and citation rewriting.
        compact = {
            "records": [{"source_id": r.source_id, "section": r.section, "text": r.text} for r in result.records],
            "insufficient_evidence": result.insufficient_evidence,
            "errors": result.errors,
        }
        return json.dumps(compact, ensure_ascii=False), full

    async def search_investigations(query: str, limit: int = 5) -> dict[str, Any]:
        limit = min(max(limit, 1), 10)
        fn = services.get("search_investigations")
        if fn:
            return await _bounded_call(fn, query=query, limit=limit)
        return {"status": "unavailable", "mock": True, "results": [],
                "message": "Investigation search data service is not connected; no NASA records were searched."}

    async def query_experimental_data(query: str, limit: int = 5,
                                     metadata_filters: dict[str, Any] | None = None) -> dict[str, Any]:
        limit = min(max(limit, 1), 10)
        fn = services.get("query_experimental_data")
        if fn:
            return await _bounded_call(fn, query=query, filters=metadata_filters or {}, limit=limit)
        return {"status": "unavailable", "mock": True, "records": [],
                "message": "Experimental measurement service is not connected; no measured values are available."}

    async def compare_experiments(investigation_a: str, investigation_b: str) -> dict[str, Any]:
        fn = services.get("compare_experiments")
        if fn:
            return await _bounded_call(fn, investigation_a=investigation_a, investigation_b=investigation_b)
        return {"status": "unavailable", "mock": True, "investigations": [investigation_a, investigation_b],
                "message": "Comparison service is not connected; no experimental comparison was performed."}

    async def run_scientific_analysis(question: str, evidence: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        fn = services.get("run_scientific_analysis")
        if fn:
            return await _bounded_call(fn, question=question, evidence=evidence or [])
        return {"status": "unavailable", "mock": True, "analysis": None,
                "message": "Deterministic scientific analysis service is not connected; no analysis was computed."}

    async def verify_evidence(claim: str, evidence: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        return verify_claim(claim, evidence or []).model_dump(mode="json")

    specs = [
        (search_documents, "search_documents", "Search the research documents; returns the top-k passages with their source file (source_id) and section.", DocumentSearchArgs),
        (search_investigations, "search_investigations", "Find NASA investigations (catalog entry plus the number of loaded PSI tests, measured ranges and outcome counts) matching a topic or name. An unavailable result must not be treated as a NASA finding.", SearchArgs),
        (query_experimental_data, "query_experimental_data", "Filter the loaded NASA PSI test data (FLEX, CFI, ACME CFI-G and Flame Design, BASS, BASS-II, Saffire I-III, SAME, SAME-R, SPICE; ACME BRE/CLD/E-FIELD/s-Flame, SLICE, FLEX-2 and DAFT as test-day or condition summaries via record_type) and get the matching test count, measured ranges, outcome counts, burning/spread rates and example tests. Never infer missing measurement values. " + FILTER_HELP, FilteredSearchArgs),
        (compare_experiments, "compare_experiments", "Compare two investigations side by side: hardware, fuels, samples, variables, loaded test counts, measured ranges and where their ranges overlap.", ComparisonArgs),
        (run_scientific_analysis, "run_scientific_analysis", "For investigations named in the question, compute how outcomes (extinguished or burned) vary with oxygen fraction, pressure, suppressant (CO2/He) and fuel, plus burning rate K by fuel. Use this for 'how does X affect Y' questions instead of reasoning from totals.", AnalysisArgs),
        (verify_evidence, "verify_evidence", "Check whether a claim has supplied source identifiers and whether its numeric tokens appear in the evidence. This is not scientific validation.", VerificationArgs),
    ]
    return [StructuredTool.from_function(coroutine=fn, name=name, description=description, args_schema=schema,
                                         **({"response_format": "content_and_artifact"} if fn is search_documents else {}))
            for fn, name, description, schema in specs]
