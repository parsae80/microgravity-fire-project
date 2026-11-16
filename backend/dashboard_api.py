"""Dashboard REST API. Every data value comes from curated files or explicit scenarios."""
from __future__ import annotations
import json
import math
from typing import Any
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse
from pathlib import Path
from backend.config import HABITATS
from backend.data.loader import load_tests
from backend.data.registry import REGISTRY
from backend.compare import compare_tests
from backend.envelope import build_envelope
from backend.ranking import rank
from backend.models.store import model_card
from backend.schemas import PredictRequest
from backend.services import predict_payload, UnknownHabitat
from backend.utils import clean, records
from backend.safety_evidence import safety_evidence
from backend.data.psi_metadata import metadata_by_investigation

router=APIRouter(prefix='/api',tags=['dashboard'])

def _json_weights(weights: str | None) -> dict | None:
    if not weights: return None
    try:
        parsed=json.loads(weights)
        if not isinstance(parsed,dict): raise ValueError('weights must be an object')
        return parsed
    except (json.JSONDecodeError,ValueError) as exc:
        raise HTTPException(422,detail=f'Invalid weights JSON: {exc}') from exc

def _csv_functions(functions: str | None):
    return [f.strip() for f in functions.split(',') if f.strip()] if functions is not None else None

@router.get('/habitats')
def habitats() -> list[dict]:
    return [h.to_dict() for h in HABITATS.values()]

@router.get('/investigations')
def investigations(habitat: str | None = None) -> list[dict]:
    # Basic registry display is independent of unmeasured atmospheric relevance.
    coll=load_tests()
    meta=metadata_by_investigation()
    result=[]
    for inv in REGISTRY.values():
        part=coll.tests[coll.tests['investigation_id'].eq(inv.investigation_id)] if not coll.tests.empty else coll.tests
        n_tests=int(part['record_type'].eq('test').sum()) if len(part) else 0
        # Summary rows (test days, sessions, condition ranges) are records, not tests.
        result.append({**inv.to_dict(),'n_tests':n_tests,'n_summary_records':int(len(part))-n_tests,
                       'summary_record_types':sorted(set(part['record_type'])-{'test'}) if len(part) else [],
                       'data_status':'loaded' if len(part) else 'no_data',
                       # Official PSI page text and publication list, when its i_Investigation.txt is downloaded.
                       'psi_page':{k:meta[inv.investigation_id][k] for k in ('objective','approach','hypothesis',
                                   'research_impacts','keywords','publications','start_date','end_date')}
                                  if inv.investigation_id in meta else None})
    if habitat is not None and habitat not in HABITATS: raise HTTPException(404,'Unknown habitat')
    return result

@router.get('/investigations/{investigation_id}')
def investigation_detail(investigation_id: str) -> dict:
    if investigation_id not in REGISTRY: raise HTTPException(404,'Unknown investigation')
    part=load_tests().tests
    part=part[part['investigation_id'].eq(investigation_id)] if not part.empty else part
    return {**REGISTRY[investigation_id].to_dict(),'n_tests':int(part['record_type'].eq('test').sum()) if len(part) else 0,
            'n_records':int(len(part)),'tests':records(part.head(100))}

@router.get('/tests')
def tests(investigation_id: str | None = None, family: str | None = None,
          fuel_name: str | None = None, oxygen_location: str | None = None,
          min_o2: float | None = None, max_o2: float | None = None,
          min_pressure_kpa: float | None = None, max_pressure_kpa: float | None = None,
          limit: int = Query(250,ge=1,le=2000), offset: int = Query(0,ge=0)) -> list[dict]:
    df=load_tests().tests
    for col,value in [('investigation_id',investigation_id),('family',family),('fuel_name',fuel_name),('oxygen_location',oxygen_location)]:
        if value is not None: df=df[df[col].str.casefold().eq(value.casefold()).fillna(False)]
    for col,lower,upper in [('x_o2',min_o2,max_o2),('pressure_kpa',min_pressure_kpa,max_pressure_kpa)]:
        if lower is not None:
            if not math.isfinite(lower): raise HTTPException(422,'Nonfinite filter')
            df=df[df[col].ge(lower).fillna(False)]
        if upper is not None:
            if not math.isfinite(upper): raise HTTPException(422,'Nonfinite filter')
            df=df[df[col].le(upper).fillna(False)]
    return records(df.iloc[offset:offset+limit])

@router.get('/rank')
def ranking(habitat: str = 'iss', weights: str | None = None, functions: str | None = None) -> list[dict]:
    try: return clean(rank(habitat,_json_weights(weights),_csv_functions(functions)))
    except ValueError as exc: raise HTTPException(422,detail=str(exc)) from exc

@router.post('/predict')
def predict(request: PredictRequest) -> dict:
    try: return predict_payload(request.family,request.inputs,request.habitat)
    except UnknownHabitat as exc: raise HTTPException(404,detail=f'Unknown habitat: {exc}') from exc

@router.get('/envelope')
def envelope(habitat: str | None = None) -> dict:
    if habitat and habitat not in HABITATS: raise HTTPException(404,'Unknown habitat')
    return clean(build_envelope(habitat))

@router.get('/compare')
def compare(test_a: str, test_b: str) -> dict:
    return clean(compare_tests(test_a,test_b))

@router.get('/model-card')
def models() -> list[dict]: return clean(model_card())

@router.get('/safety-evidence')
def safety_evidence_route() -> dict:
    return clean(safety_evidence())

@router.get('/provenance')
def provenance() -> dict:
    coll=load_tests()
    return {'status':'loaded' if not coll.tests.empty else 'no_data','loaded_rows':len(coll.tests),
            'source_files':coll.sources,'actions':[p.to_dict() for p in coll.provenance],
            'note':'Audit log of CSV ingestion. Empty data does not imply physical absence of fire.'}

@router.get('/telemetry')
def telemetry_status() -> dict:
    from backend.telemetry import telemetry_available
    return {'status':'available' if telemetry_available() else 'not_configured',
            'message':'Telemetry processing requires sourced time-series data and an installed analysis pipeline.'}

@router.get('/figures')
def figure_search(q: str, limit: int = Query(10,ge=1,le=50)) -> dict:
    from backend.rag.index import search
    hits=search(q,kind='figures',limit=limit)
    return {'status':'ok' if hits else 'no_data','records':hits,
            'note':'Original human captions; no visual embedding inference enabled.'}

@router.get('/figures/{figure_id}')
def figure_metadata(figure_id: str) -> dict:
    from backend.rag.index import DEFAULT_INDEX
    import sqlite3
    if not DEFAULT_INDEX.exists(): raise HTTPException(404,'Figure corpus is not indexed')
    with sqlite3.connect(DEFAULT_INDEX) as db:
        db.row_factory=sqlite3.Row
        row=db.execute('SELECT * FROM figures WHERE figure_id=?',(figure_id,)).fetchone()
    if row is None: raise HTTPException(404,'Unknown figure identifier')
    r=dict(row);r['metadata']=json.loads(r['metadata'] or '{}')
    r['asset_url']=f'/api/figures/{figure_id}/asset'
    return r

@router.get('/figures/{figure_id}/asset')
def figure_asset(figure_id: str):
    from backend.rag.index import DEFAULT_MANIFEST
    try:
        manifest=json.loads(DEFAULT_MANIFEST.read_text(encoding='utf-8'))
    except (OSError,ValueError): raise HTTPException(404,'Figure manifest is not installed')
    for fig in manifest.get('figures',[]):
        if fig.get('figure_id') != figure_id: continue
        # Manifest paths are untrusted. Resolve within manifest directory.
        path=(DEFAULT_MANIFEST.parent / fig['image_path']).resolve()
        if not path.is_relative_to(DEFAULT_MANIFEST.parent.resolve()): raise HTTPException(403,'Invalid figure path')
        if not path.is_file() or path.suffix.lower() not in ('.png','.jpg','.jpeg','.webp','.gif'):
            raise HTTPException(404,'Unsupported or missing image')
        return FileResponse(path,headers={'Cache-Control':'public, max-age=3600'})
    raise HTTPException(404,'Unknown figure')
