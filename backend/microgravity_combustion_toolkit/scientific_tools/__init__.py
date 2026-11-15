"""Microgravity combustion *inputs* and restricted idealized droplet calculations.

This package is not a predictive fire safety/flammability simulation.
"""

from .pressure import convert_pressure
from .oxygen import normalize_oxygen, calculate_partial_o2
from .gravity import classify_gravity
from .atmosphere import compare_atmospheres
from .droplet import calculate_d2_burning_time, calculate_d2_diameter
from .validation import validate_conditions
from .models import ScientificResult, GravityClass, PressureUnit, OxygenUnit
from .quantities import Quantity
from .provenance import Source, Uncertainty, Measurement, ExperimentRun
from .cases import ExperimentCase, Atmosphere, SpeciesFraction, Fuel, Geometry, Flow, GravityEnvironment
from .applicability import assess_model_applicability, ApplicabilityReport

__version__ = "0.4.1"

__all__ = [
    "convert_pressure", "normalize_oxygen", "calculate_partial_o2",
    "classify_gravity", "compare_atmospheres", "calculate_d2_burning_time",
    "calculate_d2_diameter", "validate_conditions", "ScientificResult",
    "GravityClass", "PressureUnit", "OxygenUnit", "Quantity", "Source",
    "Uncertainty", "Measurement", "ExperimentRun", "ExperimentCase",
    "Atmosphere", "SpeciesFraction", "Fuel", "Geometry", "Flow", "GravityEnvironment",
    "assess_model_applicability", "ApplicabilityReport", "__version__",
]
