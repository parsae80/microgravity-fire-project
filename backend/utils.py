"""Serialization helpers for DataFrame-derived scientific records."""
from __future__ import annotations
import math
from dataclasses import is_dataclass,asdict
from datetime import date,datetime
from pathlib import Path
from typing import Any
import pandas as pd

def clean(obj: Any) -> Any:
    if obj is None or obj is pd.NA: return None
    if is_dataclass(obj): return clean(asdict(obj))
    if isinstance(obj,dict): return {str(k):clean(v) for k,v in obj.items()}
    if isinstance(obj,(list,tuple,set)): return [clean(v) for v in obj]
    if isinstance(obj,(date,datetime,Path)): return str(obj)
    if hasattr(obj,'item'):
        try: return clean(obj.item())
        except (TypeError,ValueError,AttributeError): pass
    if isinstance(obj,float): return obj if math.isfinite(obj) else None
    try:
        if bool(pd.isna(obj)): return None
    except (TypeError,ValueError): pass
    return obj

def records(df: pd.DataFrame) -> list[dict]:
    return clean(df.to_dict(orient='records')) if df is not None and not df.empty else []
