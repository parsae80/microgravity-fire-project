"""Empirical oxygen-pressure coverage; never generate hypothetical measurements."""
from __future__ import annotations
from backend.config import HABITATS
from backend.data.loader import load_tests

def build_envelope(habitat: str | None = None) -> dict:
    coll = load_tests()
    df = coll.tests
    if df.empty:
        return {'status':'no_data','message':'Awaiting curated PSI test CSVs','n_microgravity_ambient_tests':0,
                'points':[], 'burner_points':[], 'habitats':[h.to_dict() for h in HABITATS.values()],
                'recommendations':[], 'gaps':[], 'coverage':{},'limitations':['No experimental envelope can be inferred without measured tests.']}
    df = df[df['gravity_g'].le(.05) & df['x_o2'].notna() & df['pressure_kpa'].notna()]
    ambient = df[df['oxygen_location']=='ambient']
    burner = df[df['oxygen_location']=='burner_supplied']
    def rows(part):
        return [{k:val for k,val in row.items() if k in ('test_id','investigation_id','source_ref','x_o2','pressure_kpa','outcome_burned','outcome_extinguished','burner_x_o2')}
                for row in part.to_dict('records')]
    return {'status':'ok' if not ambient.empty else 'no_ambient_data','n_microgravity_ambient_tests':len(ambient),
            'points':rows(ambient),'burner_points':rows(burner),'habitats':[h.to_dict() for h in HABITATS.values()],
            'recommendations':[],'gaps':[], 'coverage':{'ambient_count':len(ambient),'burner_count':len(burner)},
            'limitations':['Gap recommendations require a validated sampling strategy. Empty does not mean safe.','Burner-supplied oxygen is never plotted as ambient oxygen.']}
