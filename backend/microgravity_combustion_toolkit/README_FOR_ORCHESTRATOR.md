# LLM orchestrator — tool routing (v0.4.1)

Register `TOOL_DEFINITIONS.json`; run calls through `orchestrator_bridge.execute_tool(name, arguments)`. This README is instructions, not executable code. **No real NASA evidence bundle ships with this project.** The backend defaults to an empty bundle; call `get_prediction_evidence_status` to check whether your operator has loaded reviewed evidence.

## Which tool should I call?

| Request | Call | Important rule |
|---|---|---|
| Validate or summarize a complete experiment | `inspect_experiment_case(case)` | **Do not pass `target` for new integrations**; legacy target is deprecated. |
| Find available model IDs | `list_prediction_models()` | Lists planned and disabled models too. |
| Can the idealized constant-K d² baseline apply? | `assess_model_applicability(case, model_id="idealized_constant_K_d2_law")` | **Canonical gate.** Requires a complete case and matching measured K conditions; read `applicability.decision`. |
| Calculate Gr, Re, Ri | `calculate_transport_screening(inputs)` | Call **directly** with properties. Despite the API name, this is **not** a flame-regime or safety screen. |
| Find reported cool flames | `flag_possible_cool_flame_regime(query)` | Call directly; needs reviewed observations. No observations ≠ observed absence. |
| Check K between two sets of conditions | `assess_coefficient_transfer(query)` | Call directly; transfer between different conditions requires reviewed validation windows. |
| Check bundle state | `get_prediction_evidence_status()` | Shipped default is unconfigured, with 0 records. |

Other calculations (`convert_pressure`, `normalize_oxygen`, `calculate_partial_o2`, `classify_gravity`, `compare_atmospheres`, `calculate_d2_burning_time`, `calculate_d2_diameter`, `validate_conditions`) are **mathematical/input utilities**; they do not determine flame extinction or spacecraft safety. For the two d² arithmetic utilities, first check full-case applicability when relating results to an experiment.

## How to interpret gate results

- `research_only`: the constant-K **arithmetic baseline** passed project checks. Not a validated flame prediction. Report assumptions, warnings, and exclusions.
- `defer_to_tool`: the requested tool (Gr/Re/Ri, cool-flame matching, K-transfer assessment) has its **own input/evidence checks**. Call it directly and read **its own** `status`. Not a prediction approval.
- `blocked`: do not run the requested model. Explain missing or incompatible conditions; do not substitute an unrelated calculation.

The outer `status="success"` only says the gate ran. Read **`applicability.decision`** and **`applicability.warnings`**, not just the outer status. For diagnostic/evidence tools, `insufficient_inputs` means ask for data; `insufficient_evidence` means no supported evidence available. Never invent missing measurements.

## Flow policy for constant-K d²

Default is **exactly zero** measured sample-relative, steady flow. To review **nonzero flow up to 0.01 m/s (1 cm/s)**, the user or calling application must **explicitly opt in**:

```python
# "case" must be a complete, already provided ExperimentCase JSON object.
result = execute_tool("assess_model_applicability", {
    "case": case,
    "model_id": "idealized_constant_K_d2_law",
    "allow_near_quiescent_flow": True
})
```
`case` must match `schemas/experiment_case.schema.json`. At nonzero flow, K's measured flow speed **and direction** must also match the case; a zero-flow K cannot be silently reused. The 1 cm/s cap is a **project convention**, not a validated fluid-dynamics threshold. Surface the returned warning in the dashboard: **“Flow is low but non-zero. Constant-K assumption has additional uncertainty. This is for research insight only.”** Flow can change oxygen supply and heat transfer in microgravity; NASA FLEX (droplets) and BASS/SoFIE (solids) are research pointers, not matched evidence.

## Evidence and limits

The current distributed ZIP contains **no real NASA evidence bundle**. The host, **not the LLM**, may load a curated bundle with `load_evidence_bundle(path)` and pass it into `execute_tool(..., evidence_bundle=bundle)`. Confirm loading via `get_prediction_evidence_status`. All included examples are synthetic. Do not claim validation from a source ID, passed unit tests, or a nonempty bundle. Display assumptions, limitations, provenance, and the safety notice. **Do not use for safety-critical decisions.**
