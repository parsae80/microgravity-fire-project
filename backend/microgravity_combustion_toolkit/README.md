# Microgravity Combustion Scientific Tools (v0.4.0)

This package is a **software-tested mathematical-input and traceable experimental-case layer**, **not** a microgravity fire simulator, combustion-safety certification system, or experimental prediction engine. Success means the requested arithmetic passed validation, not that a flame will ignite, survive or extinguish. v0.3.0 added immutable cases, SI views, source-linked observations and basic case screening. v0.3.1 added the model catalog and gate; v0.3.2 strengthened coefficient matching, and v0.4.0 adds independent diagnostic/evidence tools with reviewed-dataset integration. **It still does not predict fire.**

## Prediction research utilities (v0.4.0)

The toolkit now includes **Gr/Re/Ri diagnostics**, **cool-flame evidence matching**, and **coefficient-transfer screening**. These are research calculations and assessments, not validated flame or fire-risk predictions. Tool inputs are independently checked; if data are missing or no reviewed matching observations are loaded, tools return a structured refusal instead of guessing.

Start with [the concise prediction README](scientific_tools/prediction/README.md), [the orchestrator tool guide](README_FOR_ORCHESTRATOR.md), and [the evidence schema](schemas/prediction_evidence_bundle.schema.json). The current ZIP includes a dataset integration interface, **not an imported real NASA dataset**.


## Model gate and independent tool checks

The `prediction/` package includes a model registry, validation-record inventory, and a full-case applicability gate. The constant-K droplet baseline retains conservative condition matching and `research_only` eligibility. Nonpredictive calculators and evidence tools now use their **own input and scientific checks**: the full-case gate responds with `defer_to_tool` rather than silently blocking them. Unimplemented predictive models still return `blocked`. No model has been promoted to independently validated flame prediction.

There are **15 LLM-callable tools**. See the [prediction README](scientific_tools/prediction/README.md) for routing, examples, and input requirements. The original eight scientific utility functions and legacy `inspect_experiment_case` are preserved.

**Compatibility:** `scientific_tools.assess_model_applicability(case, legacy_target)` and `scientific_tools.prediction.assess_model_applicability(case, model_id)` use different target names. The case schema remains backward-readable; older coefficient records without `gas_composition_location` are still parseable but fail the stricter d² reference-matching check.

## LLM orchestrator integration

Start with [README_FOR_ORCHESTRATOR.md](README_FOR_ORCHESTRATOR.md) for a short decision table explaining when to use each utility and when to abstain. [UPLOAD_GUIDE.md](UPLOAD_GUIDE.md) lists the exact files for knowledge-only versus executable integrations. [TOOL_DEFINITIONS.json](TOOL_DEFINITIONS.json) contains JSON tool descriptions; [orchestrator_bridge.py](orchestrator_bridge.py) dispatches selected tool calls. **Uploading files to an LLM does not make Python functions executable by itself.**

## Installation and tests

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
python examples/basic_usage.py
```

Local tests were run on Python 3.13 and Pydantic 2.13; CI is configured for Python 3.10–3.13. CI configuration is not proof that those remote jobs have run. A standard editable install can be performed without the `dev` extra.

## Experiment-case API (new in v0.3.0)

```python
from pathlib import Path
from scientific_tools import ExperimentCase, assess_model_applicability

case = ExperimentCase.model_validate_json(Path("examples/case_single_droplet.json").read_text())
print(case.si_summary())     # normalized SI values, original input units retained
print(assess_model_applicability(case, "droplet_d2_baseline").model_dump())
assert ExperimentCase.model_validate_json(case.model_dump_json()) == case
```

- `scientific_tools/quantities.py`: explicitly dimensioned finite quantities; accepted units and SI conversion, with no implicit Celsius/gauge conversion.
- `scientific_tools/provenance.py`: referenced sources, run identity, uncertainty, and separate flame-state annotations (`unknown` ≠ `not_observed` ≠ `absent`).
- `scientific_tools/cases.py`: deeply immutable strict `Atmosphere`, `Fuel`, `Geometry`, `Flow`, `GravityEnvironment`, and `ExperimentCase`; full composition closes to 1; unknown measured values use explicit `null`, not made-up zeros.
- `scientific_tools/applicability.py`: fail-closed target routing. The synthetic droplet fixture is **illustrative only**. There is currently **no validated fire prediction** API.
- `schemas/experiment_case.schema.json`: generated Pydantic input schema, with a test to prevent drift.
- `examples/case_*.json`: **synthetic** demonstration fixtures, never NASA measurements.

See [CHALLENGE_ALIGNMENT.md](CHALLENGE_ALIGNMENT.md) for what is still required to meet the NASA Space Apps interactive dashboard objective, and [PREDICTION_ARCHITECTURE.md](PREDICTION_ARCHITECTURE.md) for where to add future model predictions.

## Public tools

| Module | Function | Valid mathematical output | What it **cannot** predict |
|:--|:--|:--|:--|
| `pressure` | `convert_pressure(value, from_unit, to_unit)` | Unit conversion (psi/kPa/atm/Pa/bar), `value_kpa` | Gauge-to-absolute conversion without a reference pressure; combustion |
| `oxygen` | `normalize_oxygen(value, unit)` | O2 mole fraction from explicitly labeled mole percent/fraction | Local oxidizer transport; interchange with mass fraction |
| `oxygen` | `calculate_partial_o2(x, P_kpa, oxygen_location="unspecified")` | Ideal-gas bulk oxygen partial pressure | Oxygen concentration at a reaction surface; fire risk |
| `gravity` | `classify_gravity(gravity_g, *, microgravity_max_g=1e-3)` | **Operational**, configurable regime label | Flame behavior or universal physical regime transitions |
| `atmosphere` | `compare_atmospheres(a, b)` | Difference in bulk O2 fraction, total pressure and partial pressure | Relative flame spread/extinction or fire hazard |
| `droplet` | `calculate_d2_burning_time(d0_mm, K_mm2_s, *, endpoint_diameter_mm=0)` | Time to **assumed** droplet diameter under constant-K d²-law | Measured flame extinction |
| `droplet` | `calculate_d2_diameter(d0_mm, K_mm2_s, elapsed_time_s)` | Model diameter at a given time under constant-K d²-law | Flame radius, flame temperature, extinction |
| `validation` | `validate_conditions(...)` | Input completeness and dimensional/value checks | Physical plausibility of a flame or safety conclusions |

All return a Pydantic `ScientificResult` with `status`, `result`, `model_scope`, `assumptions`, `limitations`, `warnings`, `errors`, `references`, `inputs`, and optional `formula`. Use `.to_dict()` for a JSON-compatible structured object, including on invalid caller inputs. `references` are empty unless the specific tool supplies a verified source; callers must not assume empirical validation from an empty list.

### Example

```python
from scientific_tools import (
    convert_pressure, calculate_partial_o2,
    classify_gravity, calculate_d2_burning_time,
)

p_kpa = convert_pressure(1, "atm", "kPa").result["value"]
print(calculate_partial_o2(0.21, p_kpa, oxygen_location="ambient").to_dict())
print(classify_gravity(1e-6).result)

# K = 0.5 mm²/s is a caller-chosen example, NOT a universal fuel coefficient.
print(calculate_d2_burning_time(1.0, 0.5).to_dict())
```

### Physical and data conventions

1. **Pressure:** Absolute pressure is required for partial-pressure physics; `convert_pressure` performs unit conversion only. It cannot determine whether a supplied pressure is gauge or absolute. Zero absolute pressure is mathematically permitted but not treated as a flame-supporting atmosphere.
2. **Composition:** Oxygen quantities are **gas-phase mole fractions**. The tool makes no assumptions about local versus cabin composition; `oxygen_location` distinguishes context but does not change the calculation.
3. **Gravity:** `gravity_g` means the **effective residual acceleration magnitude in the experimental frame**, not the gravitational field strength at orbital altitude. NASA describes orbital free fall as microgravity despite a substantial Earth gravitational field. The default `1e-3 g0` cutoff is a **configurable project convention**, not a NASA-defined ignition/transport boundary. `0.05 g0` is no longer automatically "microgravity." `0.165 g0` (lunar-level acceleration) is unsupported partial gravity for predictive combustion purposes.
4. **Droplet:** The `d²`-law assumes a spherical droplet and constant, condition-specific K. The computed endpoint time is **not** a flame-extinction measurement. Visible flame loss and later cool-flame activity can complicate interpretation. The caller **must** supply K; the package never invents it.
5. **Risk:** Atmospheric composition cannot by itself establish fire hazards; real systems depend on fuel, gas flow, pressure, temperature, radiation, geometry, heat transfer and chemistry.
6. **Float inputs:** NaN, infinity, negative nonphysical magnitudes and booleans masquerading as numerical values are rejected. No conversion from string numbers is performed. Floating-point overflows return explicit errors where detected.

### Migration from the original package

- Existing function names and original positional arguments are retained. `convert_pressure("kPa")` now works correctly regardless of capitalization; Pa and bar are new supported pressure units.
- Gravity threshold changed from `0.05g` to an **explicitly user-configurable operational default** of `1e-3g`, without asserting any physics transition at that exact value. The original `GravityClass` enum **output strings remain compatible**, though input values from 0.001g to 0.05g now classify as `unsupported_partial_gravity`.
- `calculate_d2_burning_time` now optionally accepts `endpoint_diameter_mm`, which is **user supplied**, not predicted. It still returns `burning_time_s` for compatibility, but the `endpoint_kind` and `is_measured_extinction_time=False` fields clarify semantics.
- `validate_conditions` now checks absolute-pressure unit labels, fuel names, negative acceleration, temperatures and speeds; its new optional arguments are keyword-only.
- Errors contain explicit input-validation messages. Success results include `model_scope` to discourage downstream LLMs from treating basic arithmetic as high-fidelity simulation.

## What was actually verified

- **Software:** the original 101 unit tests continue to pass; new case/provenance/applicability, schema, and property tests are in `tests/`. Running these is not experimental validation.
- **Scientific equations:** Standard algebraic identities and idealized d²-law expressions are implemented and tested for numerical consistency.
- **Not done:** No experiment was fit to data; no flame shape, extinction, species transport, radiation, flow or thermal history was validated. The test count is **not** a claim of empirical physics accuracy.

For the implementation sequence, model scope and verification gates, see [ROADMAP.md](ROADMAP.md).

## Scientific context

- NASA, [What Is Microgravity?](https://www.nasa.gov/centers-and-facilities/glenn/what-is-microgravity/) — difference between orbital gravitational field and effective microgravity.
- NASA, [Studying Combustion and Fire Safety](https://www.nasa.gov/missions/station/studying-combustion-and-fire-safety/) — droplet FLEX and cool-flame observations; low-momentum flame behavior.
- NASA, [SoFIE-MIST](https://science.nasa.gov/biological-physical/investigations/sofie-mist/) — oxygen, pressure, flow and external radiation in microgravity solid-fuel research.
- NASA, [SoFIE-GEL](https://science.nasa.gov/biological-physical/investigations/sofie-gel/) — flame growth/extinction experiments and high-fidelity model comparisons.

## Reproducibility and licensing

- Python 3.10–3.13 test matrix is **configured** under `.github/workflows/test.yml`, but a local run does not establish that remote CI has executed.
- The local environment did not include Hypothesis, so its optional property-based tests were not exercised locally; deterministic metamorphic tests did run. Install `[dev]` to run the full property-based suite.
- The repository uses the MIT software license as a proposed open-source default; confirm contributor ownership and any dataset-specific license **before** publishing. Third-party NASA or other dataset permissions are not replaced by the code license.
