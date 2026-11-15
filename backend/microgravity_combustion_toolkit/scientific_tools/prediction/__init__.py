"""Research tools: applicability, transport diagnostics, evidence and transfer.

All tools independently validate their inputs. None predicts spacecraft fire
risk, extinction, flame spread, or certified combustion behavior.
"""
from .applicability import assess_model_applicability
from .contracts import ApplicabilityAssessment, PredictionPoint, PredictionResult
from .registry import ModelSpecification, get_model, list_models
from .validation_registry import ValidationRecord, get_validation_record, list_validation_records
from .outcomes import ToolOutcome
from .dimensionless import TransportInputs, calculate_transport_screening
from .cool_flame import CoolFlameConditions, CoolFlameObservation, flag_possible_cool_flame_regime
from .coefficient_transfer import (
    BoundedRange, TransferConditions, CoefficientTransferQuery, ValidatedTransferWindow,
    assess_coefficient_transfer,
)
from .datasets import EvidenceBundle, EMPTY_BUNDLE, load_evidence_bundle
from .adapters import (
    cool_flame_conditions_from_case, transfer_conditions_from_case,
    transfer_conditions_from_coefficient, coefficient_query_from_case,
)

__all__ = [
    "assess_model_applicability", "ApplicabilityAssessment", "PredictionPoint", "PredictionResult",
    "ModelSpecification", "get_model", "list_models", "ValidationRecord", "get_validation_record",
    "list_validation_records", "ToolOutcome", "TransportInputs", "calculate_transport_screening",
    "CoolFlameConditions", "CoolFlameObservation", "flag_possible_cool_flame_regime",
    "BoundedRange", "TransferConditions", "CoefficientTransferQuery", "ValidatedTransferWindow",
    "assess_coefficient_transfer", "EvidenceBundle", "EMPTY_BUNDLE", "load_evidence_bundle",
    "cool_flame_conditions_from_case", "transfer_conditions_from_case",
    "transfer_conditions_from_coefficient", "coefficient_query_from_case",
]
