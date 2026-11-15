"""Controlled comparison: same hardware, exactly one differing variable."""

from __future__ import annotations

import pandas as pd

from backend.data.loader import load_tests
from backend.data.registry import REGISTRY
from backend.utils import records

NUMERIC = ("x_o2", "pressure_kpa", "x_co2", "x_he", "flow_cm_s", "d0_mm", "thickness_mm", "gravity_g")
CATEGORICAL = ("fuel_name", "flow_direction", "oxygen_location")
ABS_TOL = {"x_o2": 0.005, "x_co2": 0.005, "x_he": 0.005, "pressure_kpa": 0.5, "flow_cm_s": 0.2,
           "d0_mm": 0.05, "thickness_mm": 0.01, "gravity_g": 0.02}
REL_TOL = 0.02
SHOW = ["test_id", "investigation_id", "family", *CATEGORICAL, *NUMERIC,
        "outcome_burned", "outcome_extinguished", "k_mm2_s", "spread_rate_mm_s", "source_ref"]


def _find(tests: pd.DataFrame, ref: str) -> pd.DataFrame:
    if "/" in ref:
        inv, tid = ref.split("/", 1)
        return tests[(tests["investigation_id"] == inv) & (tests["test_id"] == tid)]
    return tests[tests["test_id"] == ref]


def _differs(a, b, col: str) -> bool:
    a_missing, b_missing = pd.isna(a), pd.isna(b)
    if a_missing and b_missing:
        return False
    if a_missing or b_missing:
        return True
    if col in NUMERIC:
        return abs(a - b) > max(ABS_TOL[col], REL_TOL * max(abs(a), abs(b)))
    return str(a) != str(b)


def compare_tests(ref_a: str, ref_b: str) -> dict:
    tests = load_tests().tests
    a, b = _find(tests, ref_a), _find(tests, ref_b)
    for ref, rows in ((ref_a, a), (ref_b, b)):
        if rows.empty:
            return {"status": "invalid", "message": f"Test '{ref}' not found.", "differing": [], "rows": []}
        if len(rows) > 1:
            return {"status": "invalid", "differing": [], "rows": [],
                    "message": f"Test '{ref}' is ambiguous; use 'INVESTIGATION/TEST_ID'."}
    ra, rb = a.iloc[0], b.iloc[0]
    rows = records(pd.concat([a, b])[SHOW])

    hw_a = REGISTRY[ra["investigation_id"]].hardware if ra["investigation_id"] in REGISTRY else None
    hw_b = REGISTRY[rb["investigation_id"]].hardware if rb["investigation_id"] in REGISTRY else None
    if hw_a is None or hw_a != hw_b:
        return {"status": "confounded", "differing": ["hardware"], "rows": rows,
                "message": "Tests ran on different hardware, so differences cannot be attributed to one variable."}

    # A 'controlled' comparison requires the essential initial conditions to be
    # known for BOTH records, not simply equally missing.
    essential = ['fuel_name','oxygen_location','x_o2','pressure_kpa','gravity_g']
    if ra['family'] == 'droplet': essential.append('d0_mm')
    elif ra['family'] in ('flow_duct','gaseous'): essential.append('flow_cm_s')
    elif ra['family']=='spacecraft_scale': essential.append('thickness_mm')
    unknown = [c for c in essential if pd.isna(ra[c]) or pd.isna(rb[c])]
    if unknown:
        return {'status':'confounded','differing':unknown,'rows':rows,
                'message':'Insufficient initial-condition metadata for a controlled comparison: '+', '.join(unknown)+'.'}
    differing = [c for c in (*CATEGORICAL, *NUMERIC) if _differs(ra[c], rb[c], c)]
    if not differing:
        return {"status": "replicates", "differing": [], "rows": rows,
                "message": "Conditions match within tolerance: these are replicates."}
    if len(differing) == 1:
        return {"status": "controlled", "differing": differing, "rows": rows,
                "message": f"Controlled comparison: only '{differing[0]}' differs."}
    return {"status": "confounded", "differing": differing, "rows": rows,
            "message": f"Confounded: {len(differing)} variables differ ({', '.join(differing)})."}
