from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Route:
    intent: str
    tools: tuple[str, ...]


TOOL_GROUPS = {
    "general_science": ("search_documents", "verify_evidence"),
    "document_retrieval": ("search_documents", "verify_evidence"),
    "measurement_query": ("query_experimental_data", "search_investigations", "search_documents", "verify_evidence"),
    "comparison": ("compare_experiments", "search_investigations", "search_documents", "verify_evidence"),
    "scientific_analysis": ("run_scientific_analysis", "query_experimental_data", "search_documents", "verify_evidence"),
}


def route_question(question: str) -> Route:
    q = question.lower()
    if any(k in q for k in ("compare", "difference between", "versus", " vs ")):
        intent = "comparison"
    elif any(k in q for k in ("measurement", "measured", "how many", "value of", "temperature", "pressure", "oxygen", "o2")):
        intent = "measurement_query"
    elif any(k in q for k in ("analyze", "analysis", "trend", "relationship", "correlat", "insight")):
        intent = "scientific_analysis"
    elif any(k in q for k in ("document", "report", "paper", "source", "cite", "study")):
        intent = "document_retrieval"
    else:
        intent = "general_science"
    return Route(intent=intent, tools=TOOL_GROUPS[intent])
