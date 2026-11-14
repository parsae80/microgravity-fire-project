# Prediction tools — Phase 1 (v0.3.1)

This folder helps the LLM orchestrator check **whether a model fits an experimental case** before running any calculation. It is a screening layer, **not a validated combustion predictor**.

## Which tool should the LLM use?

| Task | Tool | What it returns |
|---|---|---|
| Find available models | `list_prediction_models` | Model IDs, requirements, and implementation/validation status |
| Check a specific experiment | `assess_model_applicability` | Whether the selected model can be considered for that case, and why |

The LLM should call both through `orchestrator_bridge.execute_tool`. Tool arguments are defined in the root `TOOL_DEFINITIONS.json`. Use the exact `model_id` from the model list.

## Example

Run this from the project root:

```python
import json
from pathlib import Path
from orchestrator_bridge import execute_tool

case = json.loads(Path("examples/case_single_droplet.json").read_text())
result = execute_tool("assess_model_applicability", {
    "case": case,
    "model_id": "idealized_constant_K_d2_law"
})

if result["status"] == "success":
    print(result["applicability"]["decision"])
    print(result["applicability"]["reasoning"])
```

The example case is synthetic. It is for testing the tool, not demonstrating experimental accuracy.

## How to interpret the result

- **`research_only`** — The case passes the project's basic checks for an *idealized droplet d²-law calculation*. This is not permission to claim a validated prediction.
- **`blocked`** — The required data are missing, conditions are unsupported, or the model is unavailable. Do not calculate a substitute result.

`status="success"` only means the check ran. Always read `applicability.decision`, `missing_inputs`, `out_of_domain`, `reasoning`, `unmodeled_physics`, and `safety_notice` before responding to the user.

## Input requirements

Submit a complete `ExperimentCase` using `schemas/experiment_case.schema.json`. Include fuel, geometry, full gas composition, pressure, temperature, flow, effective gravity, measurements, sources, and explicit units. Gas mole fractions must total 1. **Never fill unknown values with guesses.**

For the only currently eligible arithmetic baseline (`idealized_constant_K_d2_law`), the case must also have:

- One spherical liquid droplet with a positive initial diameter.
- Measured zero sample-relative flow, marked `quiescent` and `steady`.
- Reported effective residual gravity at or below `1e-3 g0` (a project screening rule, not a NASA threshold).
- One positive, source-linked `d2_coefficient` with the correct units.
- A reported, nonzero oxygen mole fraction.

Even then, the d²-law gives only an idealized droplet diameter/time relationship, **not** flame extinction, cool-flame behavior, fire spread, or spacecraft fire risk.

## Files in this folder

| File | Purpose |
|---|---|
| `registry.py` | Model names, IDs, requirements, and limitations |
| `validation_registry.py` | Current validation evidence and gaps |
| `applicability.py` | Checks cases against model requirements |
| `contracts.py` | Standard result formats |
| `__init__.py` | Package exports |

Run tests from the project root with `python -m pytest -q`. The existing `inspect_experiment_case` tool remains available, but its older target labels are **not** interchangeable with the new model IDs.

**For the orchestrator:** explain the decision, missing data, assumptions, and limitations in plain language. Do not claim statistical confidence or experimental validation where none exists. **Do not use these tools for safety-critical decisions.**
