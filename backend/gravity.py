"""Gravity context and direct-data limitations, not partial-gravity extrapolation."""
from __future__ import annotations
from typing import Any
from backend.science_tools.physics import classify_gravity
from backend.data.loader import load_tests

def gravity_bounds(family: str, habitat: Any | None, inputs: dict) -> dict:
    # User-supplied gravity wins over the habitat preset.
    g = inputs.get('gravity_g')
    if g is None and habitat is not None: g = habitat.gravity_g
    try:
        regime = classify_gravity(g)
    except ValueError:
        regime = 'invalid_input'
    refs = []
    tests = load_tests().tests
    if not tests.empty and family in tests['family'].values:
        subset = tests[(tests['family']==family) & tests['gravity_g'].between(.95,1.05)]
        refs = [{k:row.get(k) for k in ('test_id','investigation_id','source_ref')} for row in subset.to_dict('records')[:5]]
    return {'gravity_g': g, 'requested_gravity_g':g,'regime':regime,'normal_gravity_reference':refs,
            'note': ('No direct lunar/Martian PSI combustion data; do not predict intermediate-gravity results.' if regime=='partial_gravity_no_direct_data' else 'Gravity context only; not a partial-gravity prediction.')}
