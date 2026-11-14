"""Phase 1: safe prediction-tool registry, contracts and domain screening only.

No executable or validated fire predictor is available in this package.
The separate v0.3.0 ``scientific_tools.assess_model_applicability`` API remains.
"""
from .applicability import assess_model_applicability
from .contracts import ApplicabilityAssessment, PredictionPoint, PredictionResult
from .registry import ModelSpecification, get_model, list_models
from .validation_registry import ValidationRecord, get_validation_record, list_validation_records

__all__ = [
    "assess_model_applicability", "ApplicabilityAssessment", "PredictionPoint",
    "PredictionResult", "ModelSpecification", "get_model", "list_models",
    "ValidationRecord", "get_validation_record", "list_validation_records",
]
