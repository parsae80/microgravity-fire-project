"""Scientific contract regression tests: synthetic examples only."""
from pathlib import Path
import copy
import json

import pytest
from pydantic import ValidationError

from scientific_tools import ExperimentCase, Quantity
from scientific_tools.applicability import assess_model_applicability

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "examples" / "case_single_droplet.json"


def load_raw():
    return json.loads(FIXTURE.read_text())


def validate(raw):
    # Strict Python model parsing requires tuples for immutable tuple fields.
    # The public wire-format is JSON and accepts normal JSON arrays.
    return ExperimentCase.model_validate_json(json.dumps(raw))


def test_schema_and_immutable_json_round_trip():
    obj = validate(load_raw())
    assert ExperimentCase.model_validate_json(obj.model_dump_json()) == obj
    assert obj.atmosphere.composition_map() == {"O2": 0.21, "N2": 0.79}
    with pytest.raises(ValidationError):
        obj.case_id = "not permitted"
    with pytest.raises(ValidationError):
        obj.atmosphere.species_mole_fractions[0].mole_fraction = 0.5
    with pytest.raises(TypeError):
        obj.atmosphere.species_mole_fractions[0] = obj.atmosphere.species_mole_fractions[1]
    assert obj.atmosphere.composition_map()["O2"] == 0.21


def test_si_view_retains_raw_units():
    obj = validate(load_raw())
    view = obj.si_summary()
    assert view["pressure"] == {"value": 101325.0, "unit": "Pa"}
    assert view["initial_diameter"] == {"value": 0.001, "unit": "m"}
    assert obj.atmosphere.pressure.unit == "kPa"
    assert obj.geometry.initial_diameter.unit == "mm"
    assert obj.model_dump()["atmosphere"]["pressure"]["unit"] == "kPa"


def test_schema_snapshot_generated_deterministically():
    path = ROOT / "schemas" / "experiment_case.schema.json"
    assert json.loads(path.read_text()) == ExperimentCase.model_json_schema()


@pytest.mark.parametrize("value", [None, True, "101", -1, float("nan"), float("inf")])
def test_quantity_rejects_ambiguous_or_nonfinite(value):
    raw = {"dimension": "pressure", "value": value, "unit": "kPa"}
    with pytest.raises(ValidationError):
        Quantity.model_validate(raw)


@pytest.mark.parametrize("update", [
    {"pressure_reference": "gauge"},
    {"composition_basis": "mass_fraction"},
    {"species_mole_fractions": [{"species": "O2", "mole_fraction": 0.21}]},
    {"species_mole_fractions": [{"species": "O2", "mole_fraction": 0.5},
                                {"species": "N2", "mole_fraction": 0.6}]},
    {"species_mole_fractions": [{"species": "O2", "mole_fraction": 0.21},
                                {"species": "O2", "mole_fraction": 0.79}]},
    {"species_mole_fractions": [{"species": "O2", "mole_fraction": float("nan")},
                                {"species": "N2", "mole_fraction": 0.79}]},
    {"pressure": {"dimension": "pressure", "value": 10, "unit": "kPs"}},
    {"pressure": {"dimension": "length", "value": 10, "unit": "mm"}},
])
def test_reject_bad_atmosphere(update):
    raw = load_raw()
    raw["atmosphere"].update(update)
    with pytest.raises(ValidationError):
        validate(raw)


def test_missing_pressure_reference_fails_closed():
    raw = load_raw()
    del raw["atmosphere"]["pressure_reference"]
    with pytest.raises(ValidationError):
        validate(raw)


def test_wrong_fuel_phase_and_missing_diameter():
    raw = load_raw()
    raw["fuel"]["phase"] = "gas"
    with pytest.raises(ValidationError):
        validate(raw)
    raw = load_raw()
    raw["geometry"]["initial_diameter"] = None
    with pytest.raises(ValidationError):
        validate(raw)


def test_bad_flow_and_unknown_without_fabricated_zero():
    raw = load_raw()
    raw["flow"]["speed"]["value"] = 0.01
    with pytest.raises(ValidationError):
        validate(raw)  # nonzero/quiescent contradictory
    raw = load_raw()
    raw["flow"] = {"speed": None, "direction": "unknown", "time_basis": "not_reported",
                   "reference_frame": "not reported"}
    obj = validate(raw)
    assert obj.si_summary()["flow_speed"] is None
    report = assess_model_applicability(obj, "droplet_d2_baseline")
    assert report.status == "unsupported"
    assert any("Gas flow" in x for x in report.missing_inputs)


def test_gravity_unknown_is_not_silent_microgravity():
    raw = load_raw()
    raw["gravity"].update(effective_acceleration=None, measurement_basis="not_reported")
    obj = validate(raw)
    assert obj.si_summary()["effective_acceleration"] is None
    assert assess_model_applicability(obj, "droplet_d2_baseline").status == "unsupported"


def test_measured_jitter_requires_units():
    raw = load_raw()
    raw["gravity"]["jitter_characterization"] = "measured"
    with pytest.raises(ValidationError):
        validate(raw)
    raw["gravity"]["jitter_rms"] = {"dimension": "acceleration", "value": 3e-6, "unit": "g0"}
    assert validate(raw).gravity.jitter_rms.value == 3e-6


def test_extra_fields_are_rejected():
    raw = load_raw()
    raw["flammability_risk"] = "safe"
    with pytest.raises(ValidationError):
        validate(raw)


def test_synthetic_fixtures_are_labeled():
    for f in (ROOT / "examples").glob("case_*.json"):
        case = ExperimentCase.model_validate_json(f.read_text())
        assert case.origin == "synthetic"
        assert all(s.kind == "synthetic" for s in case.sources)
        assert "SYNTHETIC" in case.case_id
