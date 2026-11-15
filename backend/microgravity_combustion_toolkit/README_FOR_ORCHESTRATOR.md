# LLM tool guide — v0.4.0

The toolkit provides **15 callable functions**. Register `TOOL_DEFINITIONS.json` and execute selected calls through `orchestrator_bridge.execute_tool`. Uploading the README alone does not install the Python tools.

## Choose tools by task

| User needs | Function | Important limit |
|---|---|---|
| Pressure conversion | `convert_pressure` | No gauge-to-absolute inference |
| Oxygen mole percent/fraction | `normalize_oxygen` | Not oxygen mass percent |
| Bulk oxygen partial pressure | `calculate_partial_o2` | Absolute pressure; not flame-local oxygen |
| Operational gravity label | `classify_gravity` | Not a flame transition threshold |
| Compare atmospheric setup | `compare_atmospheres` | Not a flammability ranking |
| Idealized droplet endpoint time | `calculate_d2_burning_time` | Requires a supplied K; not flame extinction |
| Idealized droplet diameter | `calculate_d2_diameter` | Not hot/cool flame history |
| Check basic inputs | `validate_conditions` | Not a physical prediction |
| Validate complete experiment case | `inspect_experiment_case` | Uses legacy `target` labels |
| Discover registered models | `list_prediction_models` | Unimplemented models are also listed |
| Check full-case constant-K eligibility | `assess_model_applicability` | Read `applicability.decision` |
| Calculate Gr/Re/Ri | `calculate_transport_screening` | Needs supplied gas properties; no regime cutoff |
| Find documented cool-flame observations | `flag_possible_cool_flame_regime` | Exact condition matching; needs reviewed evidence |
| Check measured K transfer | `assess_coefficient_transfer` | Only exact match or reviewed transfer windows |
| See loaded evidence availability | `get_prediction_evidence_status` | Catalog counts are not model validation |

## Routing rules

1. Select a tool that **answers the same question** the user asked. Never turn oxygen partial pressure or a d² endpoint into a fire-risk score.
2. Use supplied values and explicit units; do not guess missing measurements, fuel chemistry, temperature contrasts, gas properties or empirical K.
3. Read the new tool's `status`. `insufficient_inputs` means get the missing measurements; `insufficient_evidence` means seek curated records; `unsupported` means this model does not cover the case. Use another tool only if it still answers the original question.
4. For `assess_model_applicability`, outer `status="success"` means the gate ran. Read `applicability.decision`: `research_only`, `defer_to_tool`, or `blocked`. `defer_to_tool` sends you to the independent nonpredictive checker; **it is not a fire-prediction approval**.
5. Display the source IDs, assumptions, scientific basis, uncertainty/evidence limitations and safety notice. Report observed cool-flame evidence separately from predictions.

## Data and execution

Evidence bundles are loaded **server-side** with `scientific_tools.prediction.load_evidence_bundle`, then passed as `evidence_bundle=` to `execute_tool`. The LLM cannot supply or edit validation windows in tool arguments. With no bundle, cool-flame matching and cross-condition transfer normally return `insufficient_evidence`.

Exact fields and units are documented in `TOOL_DEFINITIONS.json`, `schemas/prediction_*.schema.json`, and `scientific_tools/prediction/README.md`. All example data supplied with the project are synthetic. No validated spacecraft fire prediction is included.
