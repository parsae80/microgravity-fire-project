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
from backend.data.registry import DOCUMENTED_ATMOSPHERE, REGISTRY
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

# Test conditions checked for "how did tests differ and how were they the same" (Space Apps challenge).
_VARIATION=[('fuel_name','fuel',None,''),('x_o2','oxygen',100,'%'),('burner_x_o2','burner oxygen',100,'%'),
            ('pressure_kpa','pressure',1/6.894757,' psi'),('x_co2','CO2',100,'%'),('x_he','helium',100,'%'),
            ('flow_cm_s','airflow',1,' cm/s'),('flow_direction','flow direction',None,''),('d0_mm','droplet size',1,' mm'),
            ('thickness_mm','sample thickness',1,' mm')]

def _variation(tests) -> dict:
    """Which recorded conditions changed between an investigation's tests, and which stayed constant (with value)."""
    varied,fixed=[],[]
    for column,label,scale,unit in _VARIATION:
        if column not in tests: continue
        values=tests[column].dropna()
        if values.empty: continue
        distinct=values.astype(str).str.lower().unique() if scale is None else values.astype(float).round(4).unique()
        if len(distinct)>1: varied.append(label)
        elif len(values)>=0.5*len(tests):  # only call it constant when most tests record it
            value=distinct[0] if scale is None else f'{float(distinct[0])*scale:.3g}'
            fixed.append(f'{label} {value}{unit}')
    return {'varied':varied,'fixed':fixed}

# Uses on Earth, condensed from each investigation's PSI "Research impacts" text (challenge: applications on Earth).
EARTH_USE = {
    'FLEX': 'Fire safety in confined or low-pressure spaces such as submarines and high-altitude aircraft, and suppressants with fewer toxic by-products.',
    'FLEX-2': 'Cleaner, more efficient liquid-fuel combustion for transport, and fuel surrogates for testing future fuels.',
    'CFI': 'Clean, high-efficiency engines (HCCI) and a better understanding of fuel octane and cetane numbers.',
    'BASS': 'Combustion models validated on simpler microgravity flames, applied to many fire and combustion problems on Earth.',
    'BASS-II': 'Fire models tested on its flames are used for flames on Earth, such as wildfires, building fires and energy recovery from waste.',
    'Saffire-I': 'Fire prevention in sealed spaces on Earth, such as mines, airplanes and submarines.',
    'Saffire-II': 'Fire prevention in sealed spaces on Earth, such as mines, airplanes and submarines.',
    'Saffire-III': 'Fire prevention in sealed spaces on Earth, such as mines, airplanes and submarines.',
    'ACME-CFI-G': 'Ultra-lean engines whose efficiency could rise from about 38% to 60%.',
    'ACME-E-FIELD': 'Using electric fields to control flames and cut pollutants and soot from fossil-fuel combustion.',
    'ACME-CLD': 'What makes flames go out, for suppressing fires and improving engine efficiency.',
    'ACME-Flame-Design': 'More efficient, lower-emission combustors, including designs for future coal power plants.',
    'SAME': 'Smoke detectors for other extreme environments, such as submarines and underwater laboratories.',
    'SAME-R': 'Smoke detectors for other extreme environments, such as submarines and underwater laboratories.',
    'DAFT': 'Particle instruments for challenging places such as submarines and underwater laboratories, where accurate smoke detection saves lives.',
    'ACME-s-Flame': 'Understanding diffusion flames to improve the power, efficiency, emissions and reliability of engines and combustion devices.',
    'SLICE': 'Cleaner, more efficient engines and industrial burners, and combustion systems designed for minimum emissions.',
    'SPICE': 'Soot models and insights that could lead to better fuel formulations and combustion processes.',
    'DAFT-2': 'Particle instruments for challenging places such as submarines and underwater laboratories, where accurate smoke detection saves lives.',
}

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
        tests_only=part[part['record_type'].eq('test')] if len(part) else part
        ambient=tests_only[tests_only['oxygen_location'].eq('ambient')] if len(tests_only) else tests_only
        def _range(frame, column):
            values=frame[column].dropna() if len(frame) and column in frame else []
            return [float(values.min()),float(values.max())] if len(values) else None
        # Summary rows (test days, sessions, condition ranges) are records, not tests.
        result.append({**inv.to_dict(),'documented_atmosphere':DOCUMENTED_ATMOSPHERE.get(inv.investigation_id),'n_tests':n_tests,'n_summary_records':int(len(part))-n_tests,
                       'summary_record_types':sorted(set(part['record_type'])-{'test'}) if len(part) else [],
                       'data_status':'loaded' if len(part) else 'no_data',
                       # Measured over loaded tests only: ambient O2 (fraction), burner O2, pressure (kPa), airflow (cm/s).
                       'ranges':{'x_o2':_range(ambient,'x_o2'),'burner_x_o2':_range(tests_only,'burner_x_o2'),
                                 'pressure_kpa':_range(tests_only,'pressure_kpa'),'flow_cm_s':_range(tests_only,'flow_cm_s')},
                       'fuels':(tests_only['fuel_name'].dropna().value_counts().head(8).index.tolist()
                                if len(tests_only) else []) or list(inv.fuels),
                       'measured_variation':_variation(tests_only) if len(tests_only) else None,
                       'usable_fraction':float((tests_only['x_o2'].notna() & tests_only['pressure_kpa'].notna()).mean())
                                         if len(tests_only) else None,
                       # Official PSI page text and publication list, when its i_Investigation.txt is downloaded.
                       'earth_use':EARTH_USE.get(inv.investigation_id),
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
def ranking(habitat: str = 'iss', functions: str | None = None) -> list[dict]:
    try: return clean(rank(habitat,_csv_functions(functions)))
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

# --- Cleaned NASA PSI test tables, offered in "Data for modeling" --------------------------------------
from functools import lru_cache as _lru_cache
from fastapi.responses import PlainTextResponse
from backend.config import DATA_DIR
import pandas as _pd

@_lru_cache(maxsize=4)
def _dataset_index(stamp: tuple) -> list[dict]:
    rows = []
    for path in sorted(DATA_DIR.glob('*.csv')):
        frame = _pd.read_csv(path, low_memory=False)
        ids = [i for i in frame.get('investigation_id', _pd.Series(dtype=str)).dropna().astype(str).unique()]
        types = frame['record_type'].fillna('test').value_counts().to_dict() if 'record_type' in frame else {'test': len(frame)}
        info = REGISTRY.get(ids[0]) if ids else None
        rows.append({'file': path.name, 'investigation_id': ids[0] if ids else None, 'investigation_ids': ids,
                     'title': info.title if info else None, 'psi_id': info.psi_id if info else None,
                     'doi': info.doi if info else None, 'n_rows': int(len(frame)), 'n_columns': int(frame.shape[1]),
                     'record_types': {str(k): int(v) for k, v in types.items()}})
    return rows

def _datasets() -> list[dict]:
    stamp = tuple(sorted((p.name, p.stat().st_mtime) for p in DATA_DIR.glob('*.csv'))) if DATA_DIR.is_dir() else ()
    return _dataset_index(stamp)

@router.get('/datasets')
def datasets() -> list[dict]:
    """Cleaned NASA PSI tables available to load into the Data Lab (same files the dashboard uses)."""
    return _datasets()

@router.get('/datasets/{file_name}', response_class=PlainTextResponse)
def dataset_file(file_name: str) -> PlainTextResponse:
    # Only names from the listing are served, so no other file can be reached.
    if file_name not in {d['file'] for d in _datasets()}:
        raise HTTPException(404, 'Unknown dataset')
    return PlainTextResponse((DATA_DIR / file_name).read_text(encoding='utf-8'), media_type='text/csv; charset=utf-8',
                             headers={'Content-Disposition': f'attachment; filename="{file_name}"'})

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


# --- Model-ready training data: exactly what each model trains on ---------------------------------------
from backend.models.specs import SPECS as _SPECS, add_derived_features as _derived
from backend.models.train import training_rows as _training_rows, feature_names as _feature_names

# Units for exported columns (fractions are 0-1 mole fractions).
_UNITS = {'x_o2': 'mole fraction', 'x_co2': 'mole fraction', 'x_he': 'mole fraction', 'pressure_kpa': 'kPa',
          'd0_mm': 'mm', 'flow_cm_s': 'cm/s', 'thickness_mm': 'mm', 'fuel_flow_mg_s': 'mg/s',
          'fuel_fraction': 'fuel mole fraction (burner flow, or chamber for oxygen-fed flames)', 'burner_x_o2': 'O2 mole fraction in burner flow',
          'o2_flow_mg_s': 'mg/s', 'd_ext_mm': 'mm', 'burn_time_s': 's', 'adiabatic_flame_temp_k': 'K', 'stoichiometric_mixture_fraction': 'fraction (Zst)',
          'outcome_disrupted': '1 = droplet broke apart', 'outcome_sooty': '1 = yellow (sooty) flame', 'inv_thickness_mm': '1/mm (1 ÷ sheet thickness)',
          'material_is_sibal': '1 = SIBAL fabric, 0 = PMMA', 'material_is_pmma': '1 = PMMA', 'k_mm2_s': 'mm²/s', 'spread_rate_mm_s': 'mm/s',
          'fuel_is_heptane': '1 = heptane, 0 = methanol', 'fuel_is_propane': '1 = propane',
          'fuel_is_ethane': '1 = ethane', 'outcome_extinguished': '1 = flame went out', 'outcome_burned': '1 = burned'}

def _model_frame(spec):
    rows = _training_rows(spec, _derived(load_tests().tests))
    cols = ['test_id', 'investigation_id', 'series_id', 'fuel_name'] + _feature_names(spec) + [spec.target, 'source_ref']
    out = rows[[c for c in dict.fromkeys(cols) if c in rows]].copy()
    out = out.rename(columns={'series_id': 'session'})
    return out

@router.get('/model-data')
def model_data() -> list[dict]:
    """Training sets for each model target, with features, target, row counts and units."""
    result = []
    cards = {c.get('spec', {}).get('id'): c for c in model_card()}
    for spec in _SPECS:
        frame = _model_frame(spec)
        card = cards.get(spec.id, {})
        cv = card.get('cross_validation') or {}
        holdout = (card.get('metrics') or {}).get('grouped_holdout') or {}
        # Reliability for the UI: withheld models failed the publication rule; a served classifier whose final
        # holdout falls below the AUC rule is 'borderline'.
        status = card.get('status', 'not_trained')
        reliability = ('borderline' if status == 'low_confidence' else 'withheld' if status != 'trained'
                       else 'borderline' if spec.kind == 'classification' and (holdout.get('test_roc_auc') or 1) < 0.7
                       else 'passed')
        result.append({'status': status, 'reliability': reliability, 'cross_validation': cv, 'holdout': holdout,
                       'limitations': card.get('limitations', []),
                       'id': spec.id, 'label': spec.label, 'family': spec.family, 'kind': spec.kind, 'target': spec.target,
                       'features': _feature_names(spec), 'n_rows': int(len(frame)),
                       'n_sessions': int(frame['session'].nunique()) if 'session' in frame and len(frame) else 0,
                       'investigations': sorted(frame['investigation_id'].dropna().unique().tolist()) if len(frame) else [],
                       'units': {c: _UNITS[c] for c in _feature_names(spec) + [spec.target] if c in _UNITS}})
    return result

@router.get('/model-data/{spec_id}.csv', response_class=PlainTextResponse)
def model_data_csv(spec_id: str) -> PlainTextResponse:
    spec = next((s for s in _SPECS if s.id == spec_id), None)
    if spec is None:
        raise HTTPException(404, 'Unknown model')
    frame = _model_frame(spec)
    return PlainTextResponse(frame.to_csv(index=False), media_type='text/csv; charset=utf-8',
                             headers={'Content-Disposition': f'attachment; filename="{spec.id}_training_data.csv"'})
