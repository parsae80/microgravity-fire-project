"""Tools the engineering-brief agent can call.

Each tool wraps an existing backend function and returns compact, display-ready
JSON (percent O2, psi) rounded to 3 significant figures, so the agent never
needs to convert units itself.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

from backend.brief import retrieve
from backend.compare import compare_tests
from backend.config import HABITATS, PSI_TO_KPA
from backend.envelope import build_envelope
from backend.models.store import model_card
from backend.ranking import rank
from backend.services import UnknownHabitat, predict_payload
from backend.utils import clean

FAMILIES = ["droplet", "flow_duct", "gaseous", "spacecraft_scale"]
FUNCTIONS = ["prevention", "detection", "suppression"]


def _sig(value: Any, digits: int = 3) -> Any:
    if isinstance(value, dict):
        return {k: _sig(v, digits) for k, v in value.items()}
    if isinstance(value, list):
        return [_sig(v, digits) for v in value]
    if isinstance(value, float) and math.isfinite(value):
        return float(f"{value:.{digits}g}")
    return value


def _psi(kpa: float | None) -> float | None:
    return None if kpa is None else kpa / PSI_TO_KPA


def _num(value: Any) -> float | None:
    try:
        out = float(value)
    except (TypeError, ValueError):
        return None
    return out if math.isfinite(out) else None


def _ranges(r: dict) -> dict:
    o2, p, f = r.get("x_o2"), r.get("pressure_kpa"), r.get("flow_cm_s")
    return {
        "o2_pct": [o2[0] * 100, o2[1] * 100] if o2 else None,
        "pressure_psi": [_psi(p[0]), _psi(p[1])] if p else None,
        "flow_cm_s": f,
    }


def _habitat_view(key: str) -> dict:
    h = HABITATS[key]
    return {"label": h.label, "o2_pct": None if h.x_o2 is None else h.x_o2 * 100,
            "pressure_psi": _psi(h.pressure_kpa), "gravity_g": h.gravity_g,
            "atmosphere_is_assumption": h.assumption, "note": h.note}


def tool_rank(habitat: str, functions: list[str] | None = None, top_k: int = 5) -> dict:
    if habitat not in HABITATS:
        return {"error": f"Unknown habitat '{habitat}'. Options: {list(HABITATS)}"}
    rows = rank(habitat, {}, functions or FUNCTIONS)
    top = [{
        "investigation_id": r["investigation_id"], "family": r["family"], "score": r["score"],
        "breakdown": r["breakdown"], "safety_functions": r["safety_functions"],
        "n_tests_loaded": r["n_tests"], "ranges": _ranges(r["ranges"]), "flags": r["flags"], "notes": r["notes"],
    } for r in rows[: max(1, min(top_k, 10))]]
    return _sig(clean({"habitat": _habitat_view(habitat), "top": top}))


def tool_predict(family: str, inputs: dict | None = None, habitat: str | None = None) -> dict:
    if family not in FAMILIES:
        return {"error": f"Unknown family '{family}'. Options: {FAMILIES}"}
    inputs = inputs or {}
    try:
        payload = predict_payload(family, inputs, habitat)
    except UnknownHabitat:
        return {"error": f"Unknown habitat '{habitat}'."}

    preds = []
    for t in payload["predictions"]:
        item: dict = {"model": t["label"], "status": t["status"], "message": t.get("message"), "units": t.get("units")}
        if t["status"] == "ok":
            if t["kind"] == "classification":
                item.update(probability_pct=t["probability"] * 100, conformal_set=t["prediction_set"])
            else:
                item.update(value=t["value"], interval=t["interval"], physics_baseline=t.get("physics_baseline"))
            cov = t.get("coverage") or {}
            item.update(coverage=cov.get("flag"), out_of_range=cov.get("out_of_range"),
                        nearest_tests=[f"{n['investigation_id']}/{n['test_id']} (source: {n['source_ref']})"
                                       for n in cov.get("nearest", [])])
        if t.get("missing_inputs"):
            item["missing_inputs"] = t["missing_inputs"]
        preds.append(item)

    x_o2, p = _num(inputs.get("x_o2")), _num(inputs.get("pressure_kpa"))
    phys = payload["physics"]
    gb = payload["gravity_bounds"]
    return _sig(clean({
        "family": family,
        "conditions": {"o2_pct": None if x_o2 is None else x_o2 * 100, "pressure_psi": _psi(p),
                       "p_o2_psi": _psi(phys.get("p_o2_kpa")), "fuel": inputs.get("fuel_name")},
        "physics": {"d2_law_K_mm2_s": phys.get("k_pred_mm2_s"), "d2_law_burn_time_s": phys.get("burn_time_pred_s"),
                    "area_density_kg_m2": phys.get("area_density_kg_m2")},
        "predictions": preds,
        "gravity_bounds": None if gb is None else {
            "gravity_g": gb["gravity_g"], "note": gb["note"],
            "normal_gravity_tests": [f"{r['investigation_id']}/{r['test_id']}" for r in gb["normal_gravity_reference"]],
        },
    }))


def tool_evidence_gaps(top_k: int = 5) -> dict:
    env = build_envelope()
    recs = [{"o2_pct": [g["x0"] * 100, g["x1"] * 100], "pressure_psi": [_psi(g["p0"]), _psi(g["p1"])],
             "nearest_habitat": g["nearest_habitat"], "relevance": g["relevance"]}
            for g in env["recommendations"][: max(1, min(top_k, 10))]]
    return _sig(clean({"microgravity_ambient_tests_loaded": env["n_microgravity_ambient_tests"],
                       "untested_conditions_near_habitats": recs}))


def tool_compare(test_a: str, test_b: str) -> dict:
    out = compare_tests(test_a, test_b)
    return clean({"status": out["status"], "message": out["message"], "differing": out["differing"]})


def tool_search_documents(query: str, k: int = 4) -> dict:
    hits = retrieve(query, k=max(1, min(k, 8)))
    if not hits:
        return {"passages": [], "note": "No matching PSI/NTRS documents loaded."}
    return _sig({"passages": [{"source": c.source, "excerpt": c.text[:600], "score": s} for c, s in hits]})


def tool_model_status() -> dict:
    entries = []
    for e in model_card():
        chosen = e.get("chosen_variant")
        entries.append({"model": e["spec"]["label"], "family": e["spec"]["family"], "status": e["status"],
                        "n_tests": e.get("n_rows"), "variant": chosen,
                        "metrics": (e.get("metrics") or {}).get(chosen) if chosen else None})
    return _sig(clean({"models": entries}))


_INPUT_PROPS = {
    "fuel_name": {"type": "string"},
    "x_o2": {"type": "number", "description": "Ambient O2 mole fraction, 0-1"},
    "pressure_kpa": {"type": "number"},
    "x_co2": {"type": "number", "description": "CO2 mole fraction, 0-1"},
    "x_he": {"type": "number", "description": "He mole fraction, 0-1"},
    "d0_mm": {"type": "number"},
    "flow_cm_s": {"type": "number"},
    "flow_direction": {"type": "string", "enum": ["opposed", "concurrent", "none"]},
    "thickness_mm": {"type": "number"},
    "density_kg_m3": {"type": "number"},
}

TOOL_SPECS: list[dict] = [
    {"name": "rank_investigations",
     "description": "Rank NASA PSI combustion investigations by relevance to a habitat. Returns score breakdowns, tested ranges and data flags.",
     "input_schema": {"type": "object", "properties": {
         "habitat": {"type": "string", "enum": list(HABITATS)},
         "functions": {"type": "array", "items": {"type": "string", "enum": FUNCTIONS}},
         "top_k": {"type": "integer", "minimum": 1, "maximum": 10}}, "required": ["habitat"]}},
    {"name": "predict_fire",
     "description": "Run the validated per-family models for given initial conditions. Returns predictions with conformal intervals, coverage flags, nearest real tests, d2-law baseline and gravity bounds.",
     "input_schema": {"type": "object", "properties": {
         "family": {"type": "string", "enum": FAMILIES},
         "inputs": {"type": "object", "properties": _INPUT_PROPS},
         "habitat": {"type": "string", "enum": list(HABITATS)}}, "required": ["family", "inputs"]}},
    {"name": "evidence_gaps",
     "description": "List untested microgravity O2/pressure conditions closest to habitat atmospheres.",
     "input_schema": {"type": "object", "properties": {"top_k": {"type": "integer", "minimum": 1, "maximum": 10}}}},
    {"name": "compare_tests",
     "description": "Check whether two tests form a controlled comparison (same hardware, one differing variable).",
     "input_schema": {"type": "object", "properties": {"test_a": {"type": "string"}, "test_b": {"type": "string"}},
                      "required": ["test_a", "test_b"]}},
    {"name": "search_documents",
     "description": "Search loaded PSI investigation descriptions and NTRS report text. Returns cited passages.",
     "input_schema": {"type": "object", "properties": {"query": {"type": "string"},
                                                        "k": {"type": "integer", "minimum": 1, "maximum": 8}},
                      "required": ["query"]}},
    {"name": "model_status",
     "description": "Training status, sample size and validation metrics of every model.",
     "input_schema": {"type": "object", "properties": {}}},
]

TOOL_IMPL: dict[str, Callable[..., dict]] = {
    "rank_investigations": tool_rank,
    "predict_fire": tool_predict,
    "evidence_gaps": tool_evidence_gaps,
    "compare_tests": tool_compare,
    "search_documents": tool_search_documents,
    "model_status": tool_model_status,
}


def run_tool(name: str, args: dict) -> dict:
    impl = TOOL_IMPL.get(name)
    if impl is None:
        return {"error": f"Unknown tool '{name}'."}
    try:
        return impl(**(args or {}))
    except Exception as exc:  # noqa: BLE001 - errors go back to the agent as tool output
        return {"error": f"{type(exc).__name__}: {exc}"}
