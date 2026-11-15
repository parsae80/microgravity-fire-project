# Prediction folder — quick use

This folder contains a **model gate**, numerical transport diagnostics and experimental-evidence matching. There is **no validated fire, extinction, flame-spread or cool-flame predictor**.

| Need | Orchestrator tool | Output |
|---|---|---|
| Registered model IDs | `list_prediction_models` | Available and planned models |
| Full-case model eligibility | `assess_model_applicability` | `research_only`, `defer_to_tool` or `blocked` |
| Gr/Re/Ri numbers | `calculate_transport_screening` | Numerical diagnostics, **not** a physical regime screen |
| Reported cool flames | `flag_possible_cool_flame_regime` | Reviewed matching observations, or insufficient evidence |
| Coefficient transfer | `assess_coefficient_transfer` | Exact conditions or reviewed transfer-window assessment |
| Evidence loading | `get_prediction_evidence_status` | Loaded dataset IDs/record counts |

**Route correctly:** Call `assess_model_applicability` only for an exact model ID and a complete `ExperimentCase`. `research_only` permits idealized constant-K arithmetic only. `defer_to_tool` means call the requested diagnostic/evidence tool **directly**; its own inputs still must pass. `blocked` means stop and explain why. The legacy `scientific_tools.assess_model_applicability(case, target)` and `inspect_experiment_case(target=...)` are deprecated; they remain strict-zero-flow compatibility wrappers.

**Flow policy:** Exact zero measured sample-relative, steady flow is the default for constant-K. An **explicit** `allow_near_quiescent_flow=true` permits the gate to consider **0 < U <= 0.01 m/s**, but only with matching source-coefficient flow and direction. It always returns the low-flow uncertainty warning. This cutoff is a project rule, **not** an experimentally validated flame boundary. Unknown flow is never treated as zero. Weak flow affects oxygen and heat transport; consult FLEX for droplets and BASS/SoFIE for solid-fuel context.

**Example (complete case from file):**

```python
import json
from pathlib import Path
from orchestrator_bridge import execute_tool

case = json.loads(Path("examples/case_single_droplet.json").read_text())
response = execute_tool("assess_model_applicability", {
    "case": case, "model_id": "idealized_constant_K_d2_law"
})
print(response["applicability"]["decision"])
print(response["warnings"])
```

Transport tool's historical name contains “screening”, but it calculates **Gr, Re and Ri only** (Ri undefined at zero Re); it does not classify safety or regimes. Tool inputs and outputs are defined in `TOOL_DEFINITIONS.json` and `schemas/prediction_*.schema.json`. Use `orchestrator_bridge.execute_tool`, not arbitrary LLM code execution.

**Evidence:** No real NASA evidence bundle is included. The backend defaults to zero observations/windows. Only your application can load reviewed `EvidenceBundle` records; the LLM must not supply evidence or invent validation. All included examples are synthetic. Display scientific limitations and safety notices. **Do not use for safety-critical decisions.**
