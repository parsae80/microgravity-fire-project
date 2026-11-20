"""Single canonical scientific tool implementation layer used by the team agent.

`TOOL_SPECS` also exposes an Anthropic-compatible registry for interoperability.
"""
from __future__ import annotations
from typing import Any, Callable
from backend.config import HABITATS
from backend.ranking import rank
from backend.services import predict_payload
from backend.envelope import build_envelope
from backend.compare import compare_tests
from backend.models.store import model_card
from backend.data.loader import load_tests
from backend.data.registry import REGISTRY
from backend.utils import clean, records
from backend.science_tools.physics import calculate_partial_o2, compare_atmospheres, calculate_d2_burning_time, convert_pressure
from backend.brief import retrieve

FAMILIES=['droplet','flow_duct','gaseous','spacecraft_scale']

def tool_rank(habitat: str, functions: list[str] | None = None, top_k: int = 5) -> dict:
    try: rows=[r for r in rank(habitat,functions) if r['parts']['objective_match']>0]
    except (ValueError,KeyError) as exc: return {'status':'invalid_input','error':str(exc)}
    return clean({'status':'ok','habitat':HABITATS[habitat].to_dict(),'top':rows[:max(1,min(top_k,10))],
                  'limitations':['Research relevance ranking, not a certified safety score.','Metadata-only matches are not measured evidence.']})

def tool_predict(family: str, inputs: dict | None = None, habitat: str | None = None) -> dict:
    try: return predict_payload(family,inputs or {},habitat)
    except (KeyError,ValueError) as exc: return {'status':'invalid_input','error':str(exc)}

def tool_evidence_gaps(top_k: int = 5) -> dict:
    env=build_envelope()
    return {'status':env['status'],'microgravity_ambient_tests_loaded':env['n_microgravity_ambient_tests'],
            'untested_conditions_near_habitats':env['recommendations'][:max(1,min(top_k,10))],
            'message':env.get('message',''),'limitations':env.get('limitations',[])}

def tool_compare(test_a: str, test_b: str) -> dict:
    return clean(compare_tests(test_a,test_b))

def tool_model_status() -> dict:
    return {'status':'ok','models':model_card()}

def tool_query_tests(investigation_id: str | None = None, fuel_name: str | None = None,
                     family: str | None = None, oxygen_location: str | None = None,
                     test_id: str | None = None,
                     min_x_o2: float | None = None, max_x_o2: float | None = None,
                     min_pressure_kpa: float | None = None, max_pressure_kpa: float | None = None,
                     gravity_g: float | None = None, limit: int = 10) -> dict:
    df=load_tests().tests
    # Agent-facing 'evidence' must have a concrete per-test source_ref.
    if not df.empty: df=df[df['source_ref'].notna() & df['source_ref'].astype(str).str.strip().ne('')]
    for key,value in [('investigation_id',investigation_id),('fuel_name',fuel_name),('family',family),('oxygen_location',oxygen_location),('test_id',test_id)]:
        if value: df=df[df[key].str.casefold().eq(value.casefold()).fillna(False)]
    if min_x_o2 is not None: df=df[df['x_o2'].ge(min_x_o2).fillna(False)]
    if max_x_o2 is not None: df=df[df['x_o2'].le(max_x_o2).fillna(False)]
    if min_pressure_kpa is not None: df=df[df['pressure_kpa'].ge(min_pressure_kpa).fillna(False)]
    if max_pressure_kpa is not None: df=df[df['pressure_kpa'].le(max_pressure_kpa).fillna(False)]
    if gravity_g is not None: df=df[df['gravity_g'].sub(gravity_g).abs().le(.02).fillna(False)]
    result=records(df.head(max(1,min(limit,50))))
    return {'status':'ok' if result else 'no_data','records':result,'n_returned':len(result),
            'message':'Only verified rows from loaded PSI CSVs are returned.' if result else 'No matching PSI test records loaded.'}

def tool_search_investigations(query: str, limit: int = 5) -> dict:
    q=query.casefold()
    tests=load_tests().tests
    hits=[{**i.to_dict(),'n_tests_loaded':int((tests['investigation_id']==i.investigation_id).sum())} for i in REGISTRY.values()
          if q in (i.investigation_id+' '+i.title+' '+i.notes+' '+i.family).casefold()]
    return {'status':'ok' if hits else 'no_data','results':hits[:max(1,min(limit,20))],
            'note':'Catalogue metadata is not experimental measurements. Verified source_refs may be empty.'}

def tool_calculate_scientific(formula: str, inputs: dict) -> dict:
    try:
        if formula=='partial_o2':
            if inputs.get('oxygen_location') == 'burner_supplied':
                return {'status':'out_of_scope','error':'Burner-supplied O2 cannot be treated as ambient partial pressure.'}
            output=calculate_partial_o2(inputs['x_o2'],inputs['pressure_kpa'])
        elif formula=='d2_burning_time':
            output=calculate_d2_burning_time(inputs['d0_mm'],inputs['k_mm2_s'])
        elif formula=='pressure_conversion':
            output={'status':'ok','value':convert_pressure(inputs['value'],inputs['from_unit'],inputs['to_unit']), 'to_unit':inputs['to_unit']}
        elif formula=='compare_atmospheres':
            output=compare_atmospheres(inputs['a'],inputs['b'])
        else:
            return {'status':'invalid_input','error':'Unknown formula. Use one of partial_o2, d2_burning_time, pressure_conversion, compare_atmospheres.'}
        output['evidence_type']='deterministic_calculation'
        return clean(output)
    except (KeyError,ValueError,TypeError) as exc:
        return {'status':'invalid_input','error':str(exc)}

def tool_search_documents(query: str, k: int = 5, metadata_filters: dict | None = None) -> dict:
    hits=retrieve(query,k=max(1,min(k,10)),metadata_filters=metadata_filters)
    return {'status':'ok' if hits else 'no_data','records':hits,'message':'Original source excerpts only. Empty means no document index or no match.'}

def tool_search_flame_images(query: str, limit: int = 5, metadata_filters: dict | None = None) -> dict:
    from backend.rag.index import search
    figures=search(query,kind='figures',limit=limit,metadata_filters=metadata_filters)
    return {'status':'ok' if figures else 'no_data','records':figures,
            'note':'Original human-written captions; lexical baseline only, not visual embeddings.'}

TOOL_IMPL: dict[str,Callable[...,dict]] = {
    'rank_investigations':tool_rank, 'predict_fire':tool_predict,'evidence_gaps':tool_evidence_gaps,
    'compare_tests':tool_compare, 'model_status':tool_model_status,'query_tests':tool_query_tests,
    'search_investigations':tool_search_investigations,'calculate_scientific':tool_calculate_scientific,
    'search_documents':tool_search_documents, 'search_flame_images':tool_search_flame_images,
}
from backend.agent.tool_schemas import ARGUMENTS, DESCRIPTIONS
TOOL_SPECS=[{'name':name,'description':DESCRIPTIONS[name],'input_schema':ARGUMENTS[name].model_json_schema()} for name,fn in TOOL_IMPL.items()]

def run_tool(name: str, args: dict | None = None) -> dict:
    import inspect
    fn=TOOL_IMPL.get(name)
    if fn is None: return {'status':'invalid_input','error':f'Unknown tool: {name}'}
    try:
        inspect.signature(fn).bind(**(args or {}))
        return clean(fn(**(args or {})))
    except (TypeError,ValueError,KeyError) as exc:
        return {'status':'invalid_input','error':str(exc)}
