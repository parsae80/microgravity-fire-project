"""Shared, validated dashboard + AI scientific services."""
from __future__ import annotations
from backend.config import HABITATS
from backend.gravity import gravity_bounds
from backend.models.core import not_trained, predict_target
from backend.models.specs import specs_for
from backend.models.store import load_artifact
from backend.physics import physics_row
from backend.science_tools.physics import validate_conditions, classify_gravity
from backend.utils import clean

class UnknownHabitat(KeyError): pass

def predict_payload(family: str, inputs: dict, habitat_key: str | None) -> dict:
    habitat=HABITATS.get(habitat_key) if habitat_key else None
    if habitat_key and habitat is None: raise UnknownHabitat(habitat_key)
    if family not in {'droplet','flow_duct','gaseous','spacecraft_scale'}: raise ValueError('Unknown model family')
    conditions=dict(inputs or {})
    if habitat and 'gravity_g' not in conditions and habitat.gravity_g is not None: conditions['gravity_g']=habitat.gravity_g
    validation=validate_conditions(conditions)
    regime=classify_gravity(conditions.get('gravity_g'))
    predictions=[]
    for spec in specs_for(family):
        if validation['status'] != 'ok':
            predictions.append({'label':spec.label,'kind':spec.kind,'status':'invalid_input','message':'; '.join(validation['errors'])})
        elif regime not in ('microgravity','unknown'):
            predictions.append({'label':spec.label,'kind':spec.kind,'status':'out_of_scope','message':'No direct partial-gravity prediction; bounds are descriptive only.'})
        else:
            try:
                artifact=load_artifact(spec)
                predictions.append(predict_target(artifact,conditions,spec) if artifact else not_trained(spec))
            except (OSError,ValueError,ImportError) as exc:
                predictions.append({'label':spec.label,'kind':spec.kind,'status':'error','message':f'Model artifact could not be used: {exc}'})
    physics = physics_row(conditions) if validation['status']=='ok' else {}
    return clean({'family':family,'habitat':habitat.to_dict() if habitat else None, 'physics':physics,
                  'predictions':predictions,'gravity_bounds':gravity_bounds(family,habitat,conditions),
                  'validation':validation,'limitations':['Research decision support; not a certified fire-safety rating.']})
