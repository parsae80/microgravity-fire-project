"""Shared service functions used by API routes and by the agent's tools."""

from __future__ import annotations

from backend.config import HABITATS
from backend.gravity import gravity_bounds
from backend.models.core import not_trained, predict_target
from backend.models.specs import specs_for
from backend.models.store import load_artifact
from backend.physics import physics_row
from backend.utils import clean


class UnknownHabitat(KeyError):
    pass


def predict_payload(family: str, inputs: dict, habitat_key: str | None) -> dict:
    habitat = HABITATS.get(habitat_key) if habitat_key else None
    if habitat_key and habitat is None:
        raise UnknownHabitat(habitat_key)
    predictions = []
    for spec in specs_for(family):
        artifact = load_artifact(spec)
        predictions.append(predict_target(artifact, inputs) if artifact else not_trained(spec))
    physics = {k: v for k, v in physics_row(inputs).items() if k != "thermal_regime"}
    return clean({
        "family": family,
        "habitat": habitat.to_dict() if habitat else None,
        "physics": physics,
        "predictions": predictions,
        "gravity_bounds": gravity_bounds(family, habitat, inputs),
    })
