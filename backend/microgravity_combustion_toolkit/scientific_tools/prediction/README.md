# Prediction Phase 1 — Scientific gatekeeping (v0.3.1)

**Start here.** This folder lets an LLM orchestrator ask **whether a specific scientific model is eligible** before it attempts any numerical prediction. It contains a model catalog, explicit validation-evidence records, an applicability checker, and a typed result contract. **It does not contain any executable, experimentally validated flame, spread, extinction, cool-flame, or spacecraft-risk predictor.**

## Quick decision guide for the LLM

| User question | Tool/function | What to do with its response |
|---|---|---|
| “What models can the system use?” | `list_prediction_models` | Show exact model IDs, what they would estimate, whether implemented, and validation status. Catalog entries are not predictions. |
| “Can this droplet case use the constant-K model?” | `assess_model_applicability` with complete `case` and `model_id="idealized_constant_K_d2_law"` | Only `research_only` permits a **separate** idealized d² arithmetic tool call with the measured/supplied K. Never call it an extinction prediction. |
| “Predict radiative extinction / cool flames / solid spread / fire risk.” | `assess_model_applicability` with the relevant exact model ID | Those models are `blocked` because they are not implemented or independently validated. Explain why, without inventing a proxy calculation. |
| “I have fuel and oxygen, but no flow or gravity measurements.” | Do **not** create an `ExperimentCase` with invented values. | Ask for missing information or state that applicability cannot be determined from the available inputs. Explicit `null` is supported for some measurements, but missing case structure is an error. |
| “Show observed NASA experiment results.” | Use an independent, referenced evidence search system, not this prediction package. | `Source` URLs/DOIs inside submitted cases are identifiers, not independently authenticated evidence. |

**Two callable LLM functions are newly registered in the repository root `TOOL_DEFINITIONS.json`:** `list_prediction_models()` and `assess_model_applicability(case, model_id)`. Their Python implementations live here, but **the LLM must invoke them through `orchestrator_bridge.execute_tool`**, not import arbitrary code.

## The only possible gate outcomes

- `decision="research_only"`: all **project-defined preliminary checks** for the one constant-K droplet mathematical baseline passed. The result still says `prediction_available=false`, `baseline_arithmetic_eligible=true`, `validation_status="not_validated_for_prediction"`. This is **not** validation of flame physics or a safety approval.
- `decision="blocked"`: a model is not implemented, important conditions are missing, or inputs are outside the registered baseline scope. **Do not call a prediction tool** and do not substitute an unrelated calculator.
- `status="success"` on the tool envelope means the **applicability assessment ran**, *not* that a predictor is permitted. Always inspect `applicability.decision`.
- There is deliberately **no** `allowed` or `validated_in_domain` result in Phase 1, and no numerical empirical confidence score.

## Package contents

| File | Purpose |
|---|---|
| `registry.py` | Fixed read-only inventory of exact `model_id`s, observable definitions, implementation status, required inputs, and excluded physics. Only the constant-K baseline has existing mathematical code elsewhere. |
| `validation_registry.py` | Per-model evidence record. Every model currently has **zero verified held-out runs**, no calibration metrics, and no independently established prediction domain. |
| `applicability.py` | Fail-closed checker of a complete `ExperimentCase` versus an exact model ID; reports missing inputs, out-of-domain conditions, reasons, uncertainty/validation caveats, and safety warnings. |
| `contracts.py` | `ApplicabilityAssessment` and future `PredictionResult` / `PredictionPoint` typed schemas. The latter cannot currently declare results `validated_in_domain`. |
| `__init__.py` | Stable Python imports for these components. |

Related files live in the root: `orchestrator_bridge.py` (safe function dispatch), `TOOL_DEFINITIONS.json` (LLM tool schemas), `schemas/experiment_case.schema.json` (case inputs), `schemas/prediction_*.schema.json` (outputs/registry), `examples/case_single_droplet.json` (entirely **synthetic**), `examples/prediction_gate_request.json` (one fully formed call), and `tests/test_prediction_gate.py`.

## How to install and run

From the repository root (the directory containing `pyproject.toml`):

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
```

Discover candidate IDs:

```python
from orchestrator_bridge import execute_tool
models = execute_tool("list_prediction_models", {})
assert models["status"] == "success"
for model in models["models"]:
    print(model["model_id"], model["implementation_status"], model["validation_record"]["status"])
```

Assess a complete case:

```python
import json
from pathlib import Path
from orchestrator_bridge import execute_tool

case = json.loads(Path("examples/case_single_droplet.json").read_text())
answer = execute_tool("assess_model_applicability", {
    "case": case,
    "model_id": "idealized_constant_K_d2_law"
})
assert answer["status"] == "success"
print(json.dumps(answer["applicability"], indent=2))
# decision=research_only, prediction_available=false, synthetic example only.
```

CLI, no LLM required:

```bash
python orchestrator_bridge.py < examples/prediction_gate_request.json
```

Direct typed Python API (for application developers, **not** an LLM script sandbox):

```python
from scientific_tools import ExperimentCase
from scientific_tools.prediction import assess_model_applicability

case = ExperimentCase.model_validate_json(open("examples/case_single_droplet.json").read())
report = assess_model_applicability(case, "idealized_constant_K_d2_law")
print(report.model_dump(mode="json"))
```

## Exact input and unit contract

`case` is a complete `ExperimentCase`, not an ad-hoc dictionary of a few numerical values. The schema requires a source-tagged experiment identifier, liquid/solid/gas fuel, geometry, full gas mole-fraction composition **summing to 1**, absolute pressure, Kelvin temperature, flow speed/direction/time basis, effective acceleration with the correct reference, and traceable measurements. Units must be explicit and supported by `scientific_tools/quantities.py`. Unknown flow and gravity can use explicitly documented `null` + `not_reported` where the case schema allows it, but the gate then blocks any model that needs them.

For the **only** preliminary arithmetic baseline, the checker requires:

1. One spherical liquid droplet (`single_droplet`) with a positive initial diameter; a solid sample or burner is rejected.
2. A **reported, exactly zero** sample-relative gas speed, `direction="quiescent"`, `time_basis="steady"`. Unknown does not mean zero. Forced flow is rejected.
3. An explicitly identified **effective residual acceleration** of no more than `1e-3 g0`. This cutoff is a *conservative project screening convention*, **not** an experimentally established flame transition or a NASA safety rule. Surface/lunar gravity must not be relabeled as microgravity.
4. A source-linked, uniquely identified, positive `d2_coefficient` with `dimension="d2_rate"`. Multiple positive coefficients are ambiguous and block the gate. The gate does **not** independently verify the source or whether K is truly condition-specific.
5. Nonzero reported O₂ mole fraction. No numerical oxygen threshold for flammability is inferred.

**Any `research_only` result only permits a separately invoked idealized droplet diameter/time calculation.** It does not predict extinction time, droplet disappearance, cool-flame persistence, flame spread, radiative loss, suppressibility, or cabin safety.

## Output fields your orchestrator must read

- `applicability.case_sha256`: canonical SHA-256 of the entire normalized input case; use to correlate audit records. This verifies consistency of supplied input, **not** external scientific provenance.
- `applicability.decision`: `research_only` or `blocked` (do not confuse with outer `status`).
- `applicability.missing_inputs`: specifically named absent measurements.
- `applicability.out_of_domain`: mismatches and unsupported conditions.
- `applicability.domain_of_validity`: documented scope; a **screening rule**, not an empirically demonstrated region.
- `applicability.unmodeled_physics`: mechanisms excluded or not yet modeled.
- `applicability.reasoning`: scientific justification (rules + known limitations), **not** a transcript of LLM private reasoning.
- `applicability.validation_evidence_status`, `validation_dataset_ids`, `independent_holdout_by_run`: no empirical validation in Phase 1.
- `applicability.confidence_statement` and `uncertainty_statement`: **qualitative absence of calibration**, not a made-up probability.
- `applicability.safety_notice`: **always** `Do not use for safety-critical decisions.`

Recommended response format for end users: **Assessment → Why → Missing data / incompatible conditions → Excluded physics → Evidence and confidence limitations → Safety warning.** Always distinguish calculation, research interpretation, and physical prediction.

## Compatibility and future prediction milestone

The existing v0.3.0 API `scientific_tools.assess_model_applicability(case, target)` and the LLM tool `inspect_experiment_case(case, target)` remain intact. Their **legacy target labels** (`droplet_d2_baseline`, `solid_flame_spread`, etc.) are different from the **new exact model IDs**; do not interchange them. The new Python gate has the same simple function name but is imported explicitly from `scientific_tools.prediction`, and its LLM tool name is `assess_model_applicability`.

When real data and run-held-out validation exist, add a **separate** predictor implementation in this folder. Review and version the model registry and evidence record; require the gate to approve that exact model/version; then populate the structured `PredictionResult` with inputs, assumptions, scientific basis, uncertainty and limitations. No generic `predict_fire` shortcut is permitted.

**These are software gatekeeping tests, not validation of microgravity combustion physics.**
