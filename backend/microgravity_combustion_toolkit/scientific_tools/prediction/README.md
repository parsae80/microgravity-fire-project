# Prediction tools

This folder handles **model eligibility, transport calculations, and evidence checks**. It does **not** predict ignition, extinction, flame spread, or spacecraft fire risk.

## Choose the right tool

| Question | LLM tool | What it returns |
|---|---|---|
| What models are registered? | `list_prediction_models` | Exact IDs and implementation status |
| Can the constant-K d² baseline be used for this full experiment? | `assess_model_applicability` | `research_only` or `blocked` |
| What are Gr, Re, and Ri? | `calculate_transport_screening` | Dimensionless values; no flame-regime threshold |
| Were cool flames reported under matching conditions? | `flag_possible_cool_flame_regime` | Matching reviewed observations, or insufficient evidence |
| Can this measured K be transferred to another case? | `assess_coefficient_transfer` | Exact-match check or registered, reviewed transfer window |
| Is an evidence catalog loaded? | `get_prediction_evidence_status` | Dataset IDs and record counts |

Use `orchestrator_bridge.execute_tool(name, arguments)`. The four new tools use one common response: `status`, `result`, `missing_inputs`, `invalid_inputs`, `out_of_domain`, `evidence_ids`, `scientific_basis`, `assumptions`, `limitations`, `validation_status`, and `suggested_next_action`.

**Statuses:** `success`, `partial`, `insufficient_inputs`, `insufficient_evidence`, `unsupported`, `invalid_input`. `success` only means the operation ran. It is **not** scientific validation.

## Examples

```python
from orchestrator_bridge import execute_tool

result = execute_tool("calculate_transport_screening", {"inputs": {
    "characteristic_length_m": 0.001,
    "acceleration_m_s2": 0.0001,
    "temperature_difference_K": 120,
    "thermal_expansion_per_K": 0.003,
    "kinematic_viscosity_m2_s": 1.8e-5,
    "flow_speed_m_s": 0.0,
    "property_source_id": "SYNTHETIC-EXAMPLE",
    "characteristic_length_basis": "initial droplet diameter",
    "temperature_difference_basis": "illustrative gas-to-ambient contrast",
    "acceleration_basis": "effective residual sample-frame value",
    "flow_reference_frame": "sample-relative"
}})
print(result["status"], result["result"])
# Gr and Re calculated; Ri is null when flow is zero.
```

For cool-flame queries, send `{"query": { ... }}` with the fields in `schemas/prediction_cool_flame_conditions.schema.json`. For transfer, use `{"query": {"source": {...}, "target": {...}, "coefficient_m2_s": ..., "coefficient_source_id": "...", "source_run_id": "..."}}` following `schemas/prediction_coefficient_transfer_query.schema.json`. Unknown measurements must stay unknown, not zero.

## Load research evidence

Evidence is provided by the **application**, not the LLM. The uploaded tool arguments cannot contain evidence records or transfer windows.

```python
from scientific_tools.prediction import load_evidence_bundle
from orchestrator_bridge import execute_tool

bundle = load_evidence_bundle("data/curated_evidence.json")
result = execute_tool("get_prediction_evidence_status", {}, evidence_bundle=bundle)
```

For the JSON CLI dispatcher, the operator can alternatively set `MGC_EVIDENCE_BUNDLE` to this local file path. The LLM cannot set that environment variable through a tool argument.

`data/curated_evidence.json` is a **path you create** after mapping and reviewing your dataset. It is not included. See `schemas/prediction_evidence_bundle.schema.json`. Preserve experiment/run IDs, sources, condition measurements and label methods. Never call unreviewed or synthetic records NASA observations. A transfer window also requires disjoint calibration/held-out runs, declared numerical ranges for every tracked condition, error results and a reviewer reference. The library checks their structure, **not the authenticity** of those claims.

Developers can map an existing `ExperimentCase` using `adapters.py`; missing measurements stay `None`. The old v0.3.2 constant-K gate still requires matching coefficient reference conditions, including the gas-composition measurement location.

## Gatekeeper rule

`assess_model_applicability(case, model_id)` has three decisions:

- `research_only`: constant-K arithmetic can be considered, **not a validated flame prediction**.
- `defer_to_tool`: the requested nonpredictive diagnostic/evidence tool has its **own input checks**. Call that tool; this decision is not an approval to predict.
- `blocked`: do not run that model. Explain the missing conditions or unsupported physics.

Do not replace a failed cool-flame query with a different calculation and call it a cool-flame answer. If no relevant tool can answer, say so.

## Files and checks

`applicability.py` and `registry.py` manage model eligibility. `dimensionless.py`, `cool_flame.py`, and `coefficient_transfer.py` are independent engines. `outcomes.py` defines their common response. `datasets.py` loads locally reviewed JSON. `adapters.py` maps the existing experiment schema.

Run from the repository root:

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
```

All example physics values are illustrative. Software tests are not experimental validation. **Do not use these tools for safety-critical decisions.**
