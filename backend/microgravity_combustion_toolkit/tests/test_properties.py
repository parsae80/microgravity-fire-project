"""Deterministic metamorphic checks plus optional Hypothesis property tests.

The CI dev environment installs Hypothesis; the core runtime need not depend on it.
"""
import json
import random

import pytest
from scientific_tools import convert_pressure, normalize_oxygen, calculate_d2_diameter


def test_pressure_metamorphic_roundtrips_without_optional_deps():
    r = random.Random(20261114)
    for _ in range(150):
        value = 10 ** r.uniform(-4, 4)
        out = convert_pressure(value, "psi", "kPa")
        back = convert_pressure(out.result["value"], "kPa", "psi")
        assert back.result["value"] == pytest.approx(value, rel=1e-12)
        json.dumps(out.to_dict(), allow_nan=False)


def test_d2_diameter_nonincreasing_without_optional_deps():
    for k in (0.02, 0.05, 0.25, 0.5):
        seq = [calculate_d2_diameter(1.0, k, t/10).result["diameter_mm"] for t in range(50)]
        assert all(a >= b for a,b in zip(seq, seq[1:]))


try:
    from hypothesis import given, settings, strategies as st
except ImportError:
    pass  # CI installs Hypothesis and runs the additional property-based checks.
else:
    @settings(max_examples=120, deadline=None)
    @given(st.floats(min_value=1e-5, max_value=1e4, allow_nan=False, allow_infinity=False))
    def test_hypothesis_pressure_roundtrip(value):
        out = convert_pressure(value, "bar", "psi")
        back = convert_pressure(out.result["value"], "psi", "bar")
        assert back.result["value"] == pytest.approx(value, rel=1e-12)

    @settings(max_examples=100, deadline=None)
    @given(st.floats(min_value=0, max_value=100, allow_nan=False, allow_infinity=False))
    def test_hypothesis_mole_percent_conversion(percent):
        out = normalize_oxygen(percent, "percent")
        assert out.status == "success"
        assert out.result["oxygen_fraction"] == pytest.approx(percent / 100.0, abs=1e-12)
