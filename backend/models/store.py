"""Load only deliberate, locally built model artifacts; no downloaded checkpoints."""
from __future__ import annotations
import json
from dataclasses import asdict
from pathlib import Path
from functools import lru_cache
from typing import Any
from backend.config import ARTIFACTS_DIR
from .specs import ModelSpec, SPECS

@lru_cache(maxsize=16)
def _load(path: str) -> Any:
    import joblib
    return joblib.load(path)  # Only load locally generated trusted files. joblib uses pickle.

def load_artifact(spec: ModelSpec) -> Any | None:
    path = ARTIFACTS_DIR / f'{spec.id}.joblib'
    if not path.is_file(): return None
    data = _load(str(path))
    if not isinstance(data,dict) or not {'pipeline','features','spec_id','calibration'} <= set(data) or data['spec_id'] != spec.id:
        raise ValueError(f'Model artifact {path} has incompatible schema')
    return data

def model_card() -> list[dict]:
    card_path=ARTIFACTS_DIR / 'model_card.json'
    saved={}
    if card_path.is_file():
        try:
            obj=json.loads(card_path.read_text())
            saved={entry['spec']['id']:entry for entry in obj if isinstance(entry,dict) and isinstance(entry.get('spec'),dict)}
        except (OSError,ValueError,KeyError,TypeError): pass
    result=[]
    for spec in SPECS:
        entry=saved.get(spec.id, {})
        trained=(ARTIFACTS_DIR / f'{spec.id}.joblib').is_file()
        # 'insufficient_skill': trained but failed grouped cross-validation, so no artifact is served.
        status='trained' if trained else ('insufficient_skill' if entry.get('status')=='insufficient_skill' else 'not_trained')
        result.append({'spec':asdict(spec),'status':status,'cross_validation':entry.get('cross_validation'),
                       'n_rows':entry.get('n_rows'), 'metrics':entry.get('metrics'), 'chosen_variant':entry.get('chosen_variant'),
                       'limitations':entry.get('limitations', ['No curated training data or validated model artifact installed.'])})
    return result
