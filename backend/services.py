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

from backend.droplet_physics import droplet_estimates

def predict_payload(family: str, inputs: dict, habitat_key: str | None) -> dict:
    habitat=HABITATS.get(habitat_key) if habitat_key else None
    if habitat_key and habitat is None: raise UnknownHabitat(habitat_key)
    if family not in {'droplet','flow_duct','gaseous','spacecraft_scale','oxygen_fed'}: raise ValueError('Unknown model family')
    conditions=dict(inputs or {})
    if habitat and 'gravity_g' not in conditions and habitat.gravity_g is not None: conditions['gravity_g']=habitat.gravity_g
    # A habitat with no fixed gravity (a spacesuit is worn in orbit and on the Moon) is evaluated at 0 g, so the
    # real limit shows (e.g. 100% O2 at 4.3 psi is outside every PSI test) instead of a missing-gravity message.
    if habitat and conditions.get('gravity_g') is None and habitat.gravity_g is None: conditions['gravity_g']=0.
    validation=validate_conditions(conditions)
    regime=classify_gravity(conditions.get('gravity_g'))
    predictions=[]
    for spec in specs_for(family):
        if validation['status'] != 'ok':
            predictions.append({'label':spec.label,'kind':spec.kind,'status':'invalid_input','message':'; '.join(validation['errors'])})
        elif regime not in ('microgravity','unknown','partial_gravity_no_direct_data'):
            predictions.append({'label':spec.label,'kind':spec.kind,'status':'out_of_scope','message':'Models are trained on microgravity tests only; no Earth-gravity prediction.'})
        else:
            try:
                artifact=load_artifact(spec)
                if regime=='partial_gravity_no_direct_data':
                    # Moon, Mars, rover: no PSI data at this gravity. Predict the same atmosphere at 0 g and label it
                    # as the microgravity bound, never as a lunar or Martian result.
                    out=predict_target(artifact,{**conditions,'gravity_g':0.},spec) if artifact else not_trained(spec)
                    out.update(basis='microgravity_bound', bound_gravity_g=0., requested_gravity_g=conditions.get('gravity_g'),
                               bound_note='Microgravity (0 g) result at this atmosphere, not a prediction at this gravity.')
                    predictions.append(out)
                else:
                    predictions.append(predict_target(artifact,conditions,spec) if artifact else not_trained(spec))
            except (OSError,ValueError,ImportError) as exc:
                predictions.append({'label':spec.label,'kind':spec.kind,'status':'error','message':f'Model artifact could not be used: {exc}'})
    physics = physics_row(conditions) if validation['status']=='ok' else {}
    if validation['status']=='ok':
        # Burn time from the trained model's K (d² law: t = d0²/K), only when that prediction was served.
        for spec, pred in zip(specs_for(family), predictions):
            if spec.id=='droplet_k' and pred.get('status')=='ok' and pred.get('value') and conditions.get('d0_mm'):
                physics['burn_time_pred_s']=float(conditions['d0_mm'])**2/float(pred['value'])
        # Textbook droplet estimates (Spalding B, gas diffusivity, classical K) beside the data-trained model.
        if family=='droplet':
            physics.update(droplet_estimates(conditions))
        # Areal density of a solid sample: thickness × density.
        if conditions.get('thickness_mm') is not None and conditions.get('density_kg_m3') is not None:
            physics['area_density_kg_m2']=float(conditions['thickness_mm'])/1000*float(conditions['density_kg_m3'])
    return clean({'family':family,'habitat':habitat.to_dict() if habitat else None, 'physics':physics,
                  'predictions':predictions,'gravity_bounds':gravity_bounds(family,habitat,conditions),
                  'validation':validation,'limitations':['Research decision support; not a certified fire-safety rating.']})
