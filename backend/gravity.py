"""Gravity context for predictions: microgravity bounds for partial-gravity habitats, never extrapolation."""
from __future__ import annotations
from typing import Any
from backend.science_tools.physics import classify_gravity
from backend.data.loader import load_tests

# Paired microgravity / normal-gravity evidence in the loaded PSI data, by model family.
ONE_G_EVIDENCE = {
    'spacecraft_scale': 'Saffire-II also burned matching samples at 1 g; each burned at least as far as in microgravity.',
    'flow_duct': 'BASS and BASS-II flew in microgravity. Saffire-II also burned matching samples at 1 g; each burned at '
                 'least as far as in microgravity.',
    'droplet': 'Droplet data: FLEX, FLEX-2 and CFI, all flown in microgravity.',
    'gaseous': 'Gas-flame data: ACME, flown in microgravity.',
    'oxygen_fed': 'Oxygen-fed flame data: ACME CFI-G inverse flames, flown in microgravity.',
}
EMULATION = 'ACME E-FIELD used an electric field to mimic partial gravity in gas flames.'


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
    partial = regime == 'partial_gravity_no_direct_data'
    note = (f'The predictions below use 0 g (microgravity) with this atmosphere. At {g} g the result is expected '
            'between this 0 g estimate and Earth gravity (1 g).' if partial
            else 'Gravity context for these predictions.')
    return {'gravity_g': g, 'requested_gravity_g': g, 'regime': regime, 'partial_gravity': partial,
            'habitat_label': habitat.label if habitat is not None else f'{g} g',
            'normal_gravity_reference': refs, 'one_g_evidence': ONE_G_EVIDENCE.get(family),
            'emulation_reference': EMULATION if family in ('gaseous', 'oxygen_fed') else '', 'note': note}
