"""Guarded predictions; do not extrapolate to lunar/Martian gravity."""
from __future__ import annotations
import math
import numpy as np
from typing import Any
from .specs import FUEL_FEATURES, ModelSpec, derive_inputs
from backend.science_tools.physics import classify_gravity, finite


def not_trained(spec: ModelSpec) -> dict:
    return {'label':spec.label,'status':'not_trained','message':f'No trained artifact available for {spec.id}',
            'kind':spec.kind,'units':spec.units, 'spec_id':spec.id}

def predict_target(artifact: dict[str,Any], inputs: dict, spec: ModelSpec | None = None) -> dict:
    label = spec.label if spec else artifact.get('spec_id','model')
    kind = spec.kind if spec else artifact.get('kind','regression')
    units = spec.units if spec else artifact.get('units')
    inputs = derive_inputs(artifact['features'], inputs)
    missing = [f for f in artifact['features'] if inputs.get(f) is None]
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
    out=[f for f,val in zip(artifact['features'],features) if f in bounds and not bounds[f][0] <= val <= bounds[f][1]]
    if out:
        return {'label':label,'kind':kind,'status':'out_of_scope','message':'Input outside validated training range; prediction withheld.', 'out_of_range':out,
                'coverage':{'flag':'extrapolation','out_of_range':out,'nearest':[]}}
    if 'nearest_coverage' in artifact:
        c=artifact['nearest_coverage']
        train=np.asarray(c['normalized'],dtype=float)
        if len(train):
            mean=np.asarray(c['mean'],dtype=float);std=np.asarray(c['std'],dtype=float)
            standardized=(np.asarray(features)-mean)/std
            nearest=float(np.min(np.linalg.norm(train-standardized,axis=1)))
            if nearest>float(c['loo_p95']):
                return {'label':label,'kind':kind,'status':'out_of_scope',
                        'message':'Standardized nearest-test distance exceeds training coverage threshold.',
                        'coverage':{'flag':'extrapolation','distance':nearest,'threshold':c['loo_p95'],'out_of_range':[],'nearest':[]}}
    model=artifact['pipeline']
    q=float(artifact['calibration'])
    if kind=='classification':
        if not hasattr(model,'predict_proba'):
            return {'label':label,'kind':kind,'status':'error','message':'Classifier lacks calibrated probability method'}
        proba=float(model.predict_proba(x)[0,1])
        if not math.isfinite(proba): return {'label':label,'status':'error','message':'Nonfinite classifier output'}
        # q is split-conformal classification score threshold; construct set via 1 - p_label <= q
        pset=[v for v,p in ((0,1-proba),(1,proba)) if 1-p <= q]
        return {'label':label,'kind':kind,'units':units,'status':'ok','probability':proba,'prediction_set':pset,
                'coverage':{'flag':'inside_box','out_of_range':[],'nearest':[]},
                'message':'Estimated classification probability; empirical conformal set (coverage is not a safety guarantee).'}
    estimate=float(model.predict(x)[0])
    if not math.isfinite(estimate): return {'label':label,'status':'error','message':'Nonfinite regressor output'}
    interval=[max(0.,estimate-q),max(0.,estimate+q)]
    return {'label':label,'kind':kind,'units':units,'status':'ok','value':estimate,'interval':interval,
            'coverage':{'flag':'inside_box','out_of_range':[],'nearest':[]},
            'message':'Empirical split-conformal interval; not a safety certification.'}
