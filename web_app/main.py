"""Flame in Freefall API.  Run from backend/:  uvicorn app.main:app --reload --port 8000"""

from __future__ import annotations

import json

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.brief import make_brief
from app.compare import compare_tests
from app.config import DEFAULT_WEIGHTS, FRONTEND_ORIGINS, HABITATS
from app.data.loader import load_tests
from app.envelope import build_envelope
from app.gravity import gravity_bounds
from app.models.core import not_trained, predict_target
from app.models.specs import specs_for
from app.models.store import load_artifact, model_card
from app.physics import physics_row
from app.ranking import all_investigations, rank
from app.schemas import BriefRequest, PredictRequest
from app.utils import clean, records


from io import StringIO

import pandas as pd
from fastapi import File, Form, UploadFile

from app.agent.agent import run_agent
from app.schemas import AgentRequest
from app.services import UnknownHabitat, predict_payload
from app.telemetry import analyze_telemetry, telemetry_available


app = FastAPI(title="Flame in Freefall API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=FRONTEND_ORIGINS, allow_methods=["*"], allow_headers=["*"])

SAFETY_FUNCTIONS = {"prevention", "detection", "suppression"}


@app.get("/api/health")
def health() -> dict:
    data = load_tests()
    return {"status": "ok", "n_tests": int(len(data.tests)), "files": list(data.files)}


@app.get("/api/habitats")
def habitats() -> list[dict]:
    return clean([h.to_dict() for h in HABITATS.values()])


@app.get("/api/investigations")
def investigations(family: str | None = None, fuel: str | None = None,
                   o2_min: float | None = None, o2_max: float | None = None) -> list[dict]:
    rows = all_investigations()
    if family:
        rows = [r for r in rows if r["family"] == family]
    if fuel:
        rows = [r for r in rows if any(fuel.lower() in f.lower() for f in r["fuels"])]
    if o2_min is not None or o2_max is not None:
        lo, hi = o2_min if o2_min is not None else 0.0, o2_max if o2_max is not None else 1.0
        rows = [r for r in rows if r["ranges"]["x_o2"] and r["ranges"]["x_o2"][1] >= lo and r["ranges"]["x_o2"][0] <= hi]
    return clean(rows)


@app.get("/api/tests")
def tests(investigation_id: str | None = None, family: str | None = None,
          limit: int = Query(500, ge=1, le=5000)) -> list[dict]:
    df = load_tests().tests
    if investigation_id:
        df = df[df["investigation_id"] == investigation_id]
    if family:
        df = df[df["family"] == family]
    return records(df.head(limit))


@app.get("/api/rank")
def rank_investigations(habitat: str = "moon_base", weights: str | None = None,
                        functions: str = "prevention,detection,suppression") -> list[dict]:
    if habitat not in HABITATS:
        raise HTTPException(404, f"Unknown habitat '{habitat}'.")
    try:
        parsed = json.loads(weights) if weights else dict(DEFAULT_WEIGHTS)
        if not isinstance(parsed, dict):
            raise ValueError
    except ValueError as exc:
        raise HTTPException(422, "weights must be a JSON object, e.g. {\"S_atm\": 0.3}") from exc
    funcs = [f for f in functions.split(",") if f in SAFETY_FUNCTIONS]
    return clean(rank(habitat, parsed, funcs))


@app.post("/api/predict")
def predict(req: PredictRequest) -> dict:
    habitat = HABITATS.get(req.habitat) if req.habitat else None
    if req.habitat and habitat is None:
        raise HTTPException(404, f"Unknown habitat '{req.habitat}'.")
    inputs = dict(req.inputs)
    predictions = []
    for spec in specs_for(req.family):
        artifact = load_artifact(spec)
        predictions.append(predict_target(artifact, inputs) if artifact else not_trained(spec))
    physics = {k: v for k, v in physics_row(inputs).items() if k != "thermal_regime"}
    return clean({
        "family": req.family,
        "habitat": habitat.to_dict() if habitat else None,
        "physics": physics,
        "predictions": predictions,
        "gravity_bounds": gravity_bounds(req.family, habitat, inputs),
    })


@app.get("/api/envelope")
def envelope(flow_min: float | None = None, flow_max: float | None = None) -> dict:
    return clean(build_envelope(flow_min, flow_max))


@app.get("/api/compare")
def compare(test_a: str, test_b: str) -> dict:
    return clean(compare_tests(test_a, test_b))


@app.post("/api/agent/brief")
def agent_brief(req: AgentRequest) -> dict:
    if req.habitat not in HABITATS:
        raise HTTPException(404, f"Unknown habitat '{req.habitat}'.")
    history = [t.model_dump() for t in req.history]
    return clean(run_agent(req.task, req.habitat, req.family, dict(req.inputs or {}),
                           history=history, style=req.style))

@app.get("/api/model-card")
def get_model_card() -> list[dict]:
    return clean(model_card())


@app.get("/api/provenance")
def provenance() -> list[dict]:
    return clean(list(load_tests().provenance))
