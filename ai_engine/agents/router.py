from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Route:
    intent: str
    tools: tuple[str, ...]


ATMOSPHERE_TOOLS = ("compare_atmospheres", "convert_pressure", "calculate_partial_o2", "normalize_oxygen")
CALCULATION_TOOLS = ATMOSPHERE_TOOLS + ("classify_gravity", "calculate_d2_burning_time", "calculate_d2_diameter",
                                        "validate_conditions")

TOOL_GROUPS = {
    "general_science": ("search_documents", "search_investigations", "verify_evidence"),
    "document_retrieval": ("search_documents", "search_investigations", "verify_evidence"),
    "measurement_query": ("query_experimental_data", "search_investigations", "search_documents", "verify_evidence",
                          *ATMOSPHERE_TOOLS),
    "comparison": ("compare_experiments", "query_experimental_data", "search_investigations", "search_documents",
                   "verify_evidence", "compare_atmospheres"),
    "scientific_analysis": ("run_scientific_analysis", "query_experimental_data", "search_investigations",
                            "search_documents", "verify_evidence"),
    "calculation": (*CALCULATION_TOOLS, "query_experimental_data", "search_documents", "verify_evidence"),
}


def route_question(question: str) -> Route:
    q = f" {question.lower()} "
    if any(k in q for k in ("compare", "difference between", "versus", " vs ")):
        intent = "comparison"
    elif any(k in q for k in ("convert", "calculate", " psi", "kpa", " atm", " bar ", "partial pressure",
                              "partial o2", " d2", "d²", "burning time", "droplet lifetime", "how long")):
        intent = "calculation"
    elif any(k in q for k in ("analyze", "analysis", "trend", "relationship", "correlat", "insight", "effect of",
                              "affect")):
        intent = "scientific_analysis"
    elif any(k in q for k in ("measurement", "measured", "how many", "value of", "temperature", "pressure", "oxygen",
                              " o2", "tests", "data", "extinguish", "went out", "spread rate", "burning rate")):
        intent = "measurement_query"
    elif any(k in q for k in ("document", "report", "paper", "source", "cite", "study")):
        intent = "document_retrieval"
    else:
        intent = "general_science"
    return Route(intent=intent, tools=TOOL_GROUPS[intent])
