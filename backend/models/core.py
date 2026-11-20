"""Guarded predictions; do not extrapolate to lunar/Martian gravity."""
from __future__ import annotations
import math
import numpy as np
from typing import Any
from .specs import FUEL_FEATURES, ModelSpec, derive_inputs
from backend.science_tools.physics import classify_gravity, finite


def not_trained(spec: ModelSpec) -> dict:
    """Explain, from the model card, why no model is served for this target."""
    message=f'No model is served for {spec.label.lower()}.'
    try:
        from backend.models.store import model_card
        card=next((c for c in model_card() if c.get('spec',{}).get('id')==spec.id),None)
    except Exception:
        card=None
    if card:
        cv=card.get('cross_validation') or {}
        if card.get('status')=='insufficient_skill':
            score=(f"AUC {cv['roc_auc']:.2f}, rule ≥ 0.70" if cv.get('roc_auc') is not None
                   else f"error {cv['mae']:.3f} vs baseline {cv['baseline_mae']:.3f}" if cv.get('mae') is not None else '')
            message=f"Withheld: in grouped cross-validation it did not beat the simple baseline{f' ({score})' if score else ''}."
        elif card.get('status')=='not_trained':
            message=f"Not enough data to train: only {card.get('n_rows',0)} usable tests with all inputs (12 needed)."
    return {'label':spec.label,'status':'withheld' if card and card.get('status')=='insufficient_skill' else 'not_trained',
            'message':message,'kind':spec.kind,'units':spec.units, 'spec_id':spec.id}

def predict_target(artifact: dict[str,Any], inputs: dict, spec: ModelSpec | None = None) -> dict:
    label = spec.label if spec else artifact.get('spec_id','model')
    kind = spec.kind if spec else artifact.get('kind','regression')
    units = spec.units if spec else artifact.get('units')
    inputs = derive_inputs(artifact['features'], inputs)
    missing = [f for f in artifact['features'] if inputs.get(f) is None]
    # A material the model was never trained on (e.g. SIBAL for the PMMA-only spread model): say so plainly.
    only = [f for f in missing if f.startswith('material_is_') and len(FUEL_FEATURES.get(f, {})) == 1]
    if only:
        material = next(iter(FUEL_FEATURES[only[0]])).upper()
        return {'label':label,'kind':kind,'units':units,'status':'out_of_scope','message':f'This model covers {material} only.'}
    if missing:
        # Report fuel features as the fuel the user must choose, e.g. 'fuel_name (heptane or methanol)'.
        missing = [f"fuel_name ({' or '.join(sorted({k for k in FUEL_FEATURES[f] if '-' not in k}))})" if f in FUEL_FEATURES else f
                   for f in missing]
        return {'label':label,'kind':kind,'units':units,'status':'missing_inputs','missing_inputs':missing}
    if inputs.get('gravity_g') is None:
        return {'label':label,'kind':kind,'status':'missing_inputs','missing_inputs':['gravity_g']}
    if inputs.get('oxygen_location') == 'burner_supplied':
        return {'label':label,'kind':kind,'status':'out_of_scope','message':'Burner-supplied oxygen model not trained for ambient conditions.'}
    if classify_gravity(inputs['gravity_g'])!='microgravity':
        return {'label':label,'kind':kind,'status':'out_of_scope','message':'Only validated microgravity predictions are supported.'}
    try:
        features=[finite(inputs[f],f) for f in artifact['features']]
    except ValueError as exc:
        return {'label':label,'kind':kind,'status':'invalid_input','message':str(exc)}
    x=np.asarray([features],dtype=float)
    bounds=artifact.get('bounds',{})
    ranges={f:bounds[f] for f in artifact['features'] if f in bounds}
    # Outside the tested conditions the model still answers, but flagged as an extrapolation: no conformal
    # interval/set (it is only valid inside the calibration data) and a caution message.
    out=[f for f,val in zip(artifact['features'],features) if f in bounds and not bounds[f][0] <= val <= bounds[f][1]]
    coverage={'flag':'inside_box','out_of_range':[],'nearest':[]}
    if out:
        coverage={'flag':'extrapolation','out_of_range':out,'nearest':[]}
    elif 'nearest_coverage' in artifact:
        c=artifact['nearest_coverage']
        train=np.asarray(c['normalized'],dtype=float)
        if len(train):
            mean=np.asarray(c['mean'],dtype=float);std=np.asarray(c['std'],dtype=float)
            standardized=(np.asarray(features)-mean)/std
            nearest=float(np.min(np.linalg.norm(train-standardized,axis=1)))
            # Within one standardized unit of a real test always counts as covered (tightly clustered data would
            # otherwise make the 95th-percentile threshold stricter than the scatter between repeat tests).
            threshold=max(float(c['loo_p95']),1.0)
            if nearest>threshold:
                coverage={'flag':'extrapolation','distance':nearest,'threshold':threshold,'out_of_range':[],'nearest':[]}
    extrapolated=coverage['flag']=='extrapolation'
    names={'x_o2':'O₂','pressure_kpa':'pressure','x_co2':'CO₂','x_he':'helium','d0_mm':'droplet size','fuel_flow_mg_s':'fuel flow',
           'fuel_fraction':'fuel fraction','flow_cm_s':'airflow','thickness_mm':'thickness','burner_x_o2':'burner O₂','o2_flow_mg_s':'O₂ flow','inv_thickness_mm':'thickness','adiabatic_flame_temp_k':'adiabatic flame temperature','stoichiometric_mixture_fraction':'mixture fraction'}
    caution=('Outside the tested range' + (f" ({', '.join(names.get(f,f) for f in out)})" if out else ': this combination of inputs is far from any training test')
             + '. Model estimate only; use with caution.')
    base={'label':label,'kind':kind,'units':units,'ranges':ranges,'coverage':coverage,'extrapolated':extrapolated}
    if artifact.get('low_confidence'):
        score=artifact.get('validation_summary') or ''
        base.update(low_data=True, data_note=f"Few data: trained on {artifact.get('n_total', artifact.get('n_rows'))} tests"
                    + (f"; validation {score}" if score else '') + '. Use with caution.')
    model=artifact['pipeline']
    q=float(artifact['calibration'])
    if kind=='classification':
        if not hasattr(model,'predict_proba'):
            return {**base,'status':'error','message':'Classifier lacks calibrated probability method'}
        proba=float(model.predict_proba(x)[0,1])
        if not math.isfinite(proba): return {**base,'status':'error','message':'Nonfinite classifier output'}
        if extrapolated:
            return {**base,'status':'ok','probability':proba,'message':caution}
        # q is split-conformal classification score threshold; construct set via 1 - p_label <= q
        pset=[v for v,p in ((0,1-proba),(1,proba)) if 1-p <= q]
        return {**base,'status':'ok','probability':proba,'prediction_set':pset,
                'message':'Estimated classification probability; empirical conformal set (coverage is not a safety guarantee).'}
    estimate=float(model.predict(x)[0])
    if not math.isfinite(estimate): return {**base,'status':'error','message':'Nonfinite regressor output'}
    if extrapolated:
        if estimate<=0:
            return {**base,'status':'out_of_scope','message':'Outside the tested range the model gives a physically impossible value (≤ 0), so no number is shown.'}
        return {**base,'status':'ok','value':estimate,'message':caution}
    interval=[max(0.,estimate-q),max(0.,estimate+q)]
    return {**base,'status':'ok','value':estimate,'interval':interval,
            'message':'Empirical split-conformal interval; not a safety certification.'}
