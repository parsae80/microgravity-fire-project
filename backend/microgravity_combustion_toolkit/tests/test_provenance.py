"""A provenance claim requires an actual source; labels remain distinct."""
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from scientific_tools import ExperimentCase, Measurement, Source

FIXTURE = Path(__file__).resolve().parents[1] / "examples" / "case_single_droplet.json"


def load_raw():
    return json.loads(FIXTURE.read_text())


def validate(raw):
    return ExperimentCase.model_validate_json(json.dumps(raw))


def test_cool_flame_and_visible_flame_are_independent():
    case = validate(load_raw())
    states = {m.variable: m.state for m in case.measurements if m.state is not None}
    assert states["visible_flame_state"] == "not_observed"
    assert states["cool_flame_evidence"] == "unknown"
    assert states["droplet_presence"] == "present"
    assert len(set(states.values())) == 3


def test_unknown_not_observed_and_absent_are_distinct():
    raw = load_raw()
    raw["measurements"][1]["state"] = "absent"
    raw["measurements"][2]["state"] = "unknown"
    assert validate(raw).measurements[1].state == "absent"
    assert validate(raw).measurements[2].state == "unknown"


def test_measurement_source_ids_must_exist():
    raw = load_raw()
    raw["measurements"][0]["source_id"] = "source-does-not-exist"
    with pytest.raises(ValidationError, match="source_id"):
        validate(raw)


def test_sources_cannot_masquerade_as_experiments():
    raw = load_raw()
    raw["origin"] = "experimental"
    with pytest.raises(ValidationError, match="external source"):
        validate(raw)
    raw["origin"] = "synthetic"
    raw["sources"][0]["kind"] = "external"
    raw["sources"][0]["url"] = "https://example.org/data"
    with pytest.raises(ValidationError, match="Synthetic"):
        validate(raw)


def test_external_source_needs_retrievable_identifier():
    with pytest.raises(ValidationError, match="source URL or DOI"):
        Source(source_id="x", kind="external", title="No URL or DOI")


def test_source_checksum_is_strict():
    with pytest.raises(ValidationError, match="sha256"):
        Source(source_id="s", kind="synthetic", title="Fixture", sha256="notsha256")


def test_uncertainty_state_is_explicit():
    raw = load_raw()
    raw["measurements"][0].pop("uncertainty")
    with pytest.raises(ValidationError):
        validate(raw)


def test_numeric_measurement_absolute_uncertainty_units_must_match():
    raw = load_raw()
    raw["measurements"][0]["uncertainty"] = {"kind":"absolute", "magnitude":0.01, "unit":"s"}
    with pytest.raises(ValidationError, match="unit"):
        validate(raw)


def test_qualitative_states_cannot_be_numbers():
    raw = load_raw()
    raw["measurements"][1]["quantity"] = {"dimension":"time", "value":1, "unit":"s"}
    raw["measurements"][1].pop("state")
    with pytest.raises(ValidationError, match="state label"):
        validate(raw)


def test_duplicate_observation_ids_rejected():
    raw = load_raw()
    raw["measurements"][1]["measurement_id"] = raw["measurements"][0]["measurement_id"]
    with pytest.raises(ValidationError, match="unique"):
        validate(raw)
