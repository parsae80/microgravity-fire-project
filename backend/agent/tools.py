"""Tools the engineering-brief agent can call.

Each tool wraps an existing backend function and returns compact, display-ready
JSON (percent O2, psi) rounded to 3 significant figures, so the agent never
needs to convert units itself.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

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
