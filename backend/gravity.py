"""Gravity context for predictions: microgravity bounds for partial-gravity habitats, never extrapolation."""
from __future__ import annotations
from typing import Any
from backend.science_tools.physics import classify_gravity
from backend.data.loader import load_tests

# Paired microgravity / normal-gravity evidence in the loaded PSI data, by model family.
ONE_G_EVIDENCE = {
    'spacecraft_scale': 'Saffire-II (PSI-99) lists a 1 g burn for 8 of its microgravity samples: every sample burned at '
                        'least as far in 1 g. See Fire-safety insights → Prevention → bounds for the Moon and Mars.',
    'flow_duct': 'BASS and BASS-II tables hold microgravity tests only. The closest paired 1 g evidence is Saffire-II '
                 '(PSI-99), where every sample burned at least as far in 1 g.',
    'droplet': 'FLEX, FLEX-2 and CFI tables hold microgravity tests only; PSI has no paired 1 g droplet results.',
    'gaseous': 'ACME tables hold microgravity tests only; PSI has no paired 1 g gas-flame results.',
}
EMULATION = ('ACME E-FIELD (PSI-22) used an electric field acting on flame ions to mimic buoyancy, as a stand-in for '
             'partial gravity in gas flames; it is not direct lunar or Martian data.')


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
    note = ('PSI has no combustion data at this gravity. The predictions shown are the microgravity (0 g) bound for '
            'this atmosphere; if gravity’s effect is steady between 0 g and 1 g, the result here lies between that '
            'bound and Earth-gravity behaviour, which these models do not predict.' if partial
            else 'Gravity context only; not a partial-gravity prediction.')
    return {'gravity_g': g, 'requested_gravity_g': g, 'regime': regime, 'partial_gravity': partial,
            'habitat_label': habitat.label if habitat is not None else f'{g} g',
            'normal_gravity_reference': refs, 'one_g_evidence': ONE_G_EVIDENCE.get(family),
            'emulation_reference': EMULATION if family == 'gaseous' or partial else '', 'note': note}
