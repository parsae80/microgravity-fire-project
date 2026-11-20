"""Canonical Pydantic argument schemas shared by agent adapters and backend tools."""
from __future__ import annotations
from typing import Any, Literal
from pydantic import BaseModel,Field

class RankArgs(BaseModel):
    habitat: str = 'iss'
    functions: list[str] | None = None
    top_k: int = Field(default=5,ge=1,le=10)
class PredictArgs(BaseModel):
    family: Literal['droplet','flow_duct','gaseous','spacecraft_scale','oxygen_fed']
    inputs: dict[str,Any] = Field(default_factory=dict)
    habitat: str | None = None
class GapArgs(BaseModel):
    top_k: int = Field(default=5,ge=1,le=10)
class CompareArgs(BaseModel):
    test_a: str
    test_b: str
class EmptyArgs(BaseModel):
    pass
class QueryArgs(BaseModel):
    investigation_id: str | None = None
    fuel_name: str | None = None
    family: str | None = None
    oxygen_location: str | None = None
    test_id: str | None = None
    min_pressure_kpa: float | None = Field(default=None,ge=0)
    max_pressure_kpa: float | None = Field(default=None,ge=0)
    gravity_g: float | None = Field(default=None,ge=0)
    min_x_o2: float | None = Field(default=None,ge=0,le=1)
    max_x_o2: float | None = Field(default=None,ge=0,le=1)
    limit: int = Field(default=10,ge=1,le=50)
class InvestigationArgs(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=5,ge=1,le=20)
class FormulaArgs(BaseModel):
    formula: Literal['partial_o2','d2_burning_time','pressure_conversion','compare_atmospheres']
    inputs: dict[str,Any]
class SearchArgs(BaseModel):
    query: str = Field(min_length=1)
    k: int = Field(default=5,ge=1,le=10)
    metadata_filters: dict[str,Any] | None = None
class ImageSearchArgs(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=5,ge=1,le=10)
    metadata_filters: dict[str,Any] | None = None

ARGUMENTS = {'rank_investigations':RankArgs,'predict_fire':PredictArgs,'evidence_gaps':GapArgs,'compare_tests':CompareArgs,
             'model_status':EmptyArgs,'query_tests':QueryArgs,'search_investigations':InvestigationArgs,
             'calculate_scientific':FormulaArgs,'search_documents':SearchArgs,'search_flame_images':ImageSearchArgs}

DESCRIPTIONS = {
 'rank_investigations':'Rank registered PSI investigations for a habitat by research relevance = (applicability × credibility × decision value)^(1/3), with a grade, reasons per factor and evidence gaps; explicitly label metadata-only scores; never claim certified safety.',
 'predict_fire':'Run the validated microgravity models (droplet: FLEX burning rate, extinction and extinction diameter; gaseous: ACME CFI-G flames in ambient oxygen; oxygen_fed: CFI-G inverse flames fed by an oxygen stream up to 85% O2). For a Moon, Mars or rover habitat, results are the microgravity (0 g) bound at that atmosphere (basis=microgravity_bound): always call them a 0 g bound, never a lunar or Martian prediction. Never invent results.',
 'evidence_gaps':'Report observed microgravity oxygen-pressure coverage. Returns no_data until verified PSI tables are installed.',
 'compare_tests':'Compare two measured PSI test identifiers (same hardware, one changed factor for controlled comparison).',
 'model_status':'Check which target models are trained and return model-card information.',
 'query_tests':'Query exact conditions from verified local PSI test CSVs; missing matches return no_data. Oxygen source must be explicit.',
 'search_investigations':'Search challenge-level investigation metadata, which is not a source of measured outcomes.',
 'calculate_scientific':'Deterministic named calculations (partial oxygen pressure, pressure conversion, d²-law, atmosphere comparison). Requires explicit inputs.',
 'search_documents':'Search actual locally indexed scientific report text by keyword. No index gives no_data, never fabricated passages.',
 'search_flame_images':'Search indexed original human-authored scientific figure captions; no visual embedding currently installed.'
}

