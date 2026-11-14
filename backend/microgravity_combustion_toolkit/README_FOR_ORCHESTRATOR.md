# LLM Orchestrator — Start Here (v0.3.1)

**Purpose:** Help an LLM select and call the correct **microgravity-combustion scientific utility**. These Python tools perform unit conversion, ideal-gas arithmetic, idealized droplet calculations, input checks and experiment-case screening. **They do not predict whether a fire starts, spreads, persists or is extinguished.** Phase 1 adds a model applicability gate and read-only model catalog; neither performs prediction.

## Choose the tool by the user's actual question

| User's request | Tool to call | Required input | Do **not** use for |
|---|---|---|---|
| “Convert 1 atm to kPa.” | `convert_pressure` | `value`, `from_unit`, `to_unit` | Gauge-to-absolute conversion without reference pressure |
| “Turn 21% oxygen into a mole fraction.” | `normalize_oxygen` | `value`, `unit` (`percent` or `fraction`) | Mass percent or oxygen at the flame surface |
| “What is bulk oxygen partial pressure?” | `calculate_partial_o2` | `oxygen_fraction` (0–1), `total_pressure_kpa` (**absolute**) | Flame oxygen depletion or flammability limits |
| “Is this effective acceleration microgravity?” | `classify_gravity` | `gravity_g` (residual/effective g/g₀ or `null`) | Determining flame shape or behavior |
| “Compare these two atmospheres.” | `compare_atmospheres` | `atmosphere_a`, `atmosphere_b` (each: oxygen fraction and absolute pressure kPa) | Saying which is safer or burns faster |
| “How long until an isolated droplet reaches this diameter in a constant-K model?” | `calculate_d2_burning_time` | `d0_mm`, `k_mm2_s`, optional `endpoint_diameter_mm` | Measured flame-extinction time |
| “What's its idealized diameter after 2 seconds?” | `calculate_d2_diameter` | `d0_mm`, `k_mm2_s`, `elapsed_time_s` | Cool-flame or flame-front predictions |
| “Are these inputs valid and complete?” | `validate_conditions` | Named conditions plus optional `require_oxygen` / `require_pressure` flags | Certification that combustion is possible |
| “Check this complete experiment using the ORIGINAL model-target screen.” | `inspect_experiment_case` | `case` object, optional legacy `target` | Generating observations or predicting hazards |
| “What prediction models are registered or planned?” | `list_prediction_models` | No arguments (`{}`) | Assuming a listed model is implemented, validated or safe |
| “Can this specific prediction model be used for this case?” | `assess_model_applicability` | Complete `case` and exact registered `model_id` | Predicting or approving any fire-safety decision |

**Mandatory prediction routing:** For a question about a future prediction, call `list_prediction_models` if the exact ID is unknown, then call `assess_model_applicability(case, model_id)` if a complete verified case exists. Inspect `applicability.decision`, **not** just the outer `status`. `blocked` means stop. `research_only` is possible only for idealized constant-K d² arithmetic and still means `prediction_available=false`. If the case is incomplete, do not fill gaps with guessed values. The new `model_id` IDs are DIFFERENT from legacy `inspect_experiment_case` `target` labels.

**Decision rule:** Only call a tool if it answers the requested calculation/validation. If a user asks about NASA results, fire suppression, ignition, material flammability, human safety, or actual prediction, use **retrieved, cited research** from a separate evidence system, or say this toolkit cannot answer it. **Do not substitute oxygen partial pressure or droplet d² outputs for a fire-risk score.**

## Values and units the LLM must respect

- Oxygen input is **gas-phase mole fraction**: 21% → `normalize_oxygen(value=21, unit="percent")` → 0.21. For `calculate_partial_o2`, supply **0.21**, not 21.
- Pressure for atmosphere physics is **absolute kPa**. `convert_pressure` changes units, not gauge/absolute reference. Supported units: `psi`, `kPa`, `atm`, `Pa`, `bar`.
- `gravity_g` denotes **effective or residual acceleration in the sample frame**, not the orbital gravitational field. The microgravity cutoff `1e-3 g₀` is a project classification convention, **not** a physical flame threshold.
- Droplet `k_mm2_s` is a **condition-specific constant-K d² coefficient supplied by the caller or verified evidence**. Never guess it from fuel name, atmosphere or gravity. An endpoint diameter of 0 is a *mathematical model endpoint*, **not** observed flame extinction.
- Unknown measurements stay unknown; don't transform unknown into zero. Source-tagged `synthetic` examples are **not NASA experimental data**. Visible flame extinction does **not** establish absence of a cool flame.

## Quick examples (JSON arguments)

**User:** “How much oxygen partial pressure at 21% O₂ and 1 atm?” Call in order:

```json
{"name":"convert_pressure","arguments":{"value":1,"from_unit":"atm","to_unit":"kPa"}}
```

Then normalize percent to fraction (or use 0.21 only when its mole basis is explicit):

```json
{"name":"normalize_oxygen","arguments":{"value":21,"unit":"percent"}}
```

```json
{"name":"calculate_partial_o2","arguments":{"oxygen_fraction":0.21,"total_pressure_kpa":101.325,"oxygen_location":"bulk atmosphere"}}
```

Expected mathematical result: approximately **21.278 kPa** (not a local flame measurement).

**User:** “Will a 1 mm fuel droplet extinguish in 2 seconds?” **Do not claim to know.** You can call `calculate_d2_diameter` **only if** a justified `k_mm2_s` is supplied, and clearly label the result an idealized droplet diameter, not extinction.

**User:** “Can you predict ignition or the safest oxygen concentration?” **No validated predictor available in v0.3.1**. Answer with limitations and, if available, cite independent NASA evidence rather than manufacturing a number.

## How to make the functions callable

1. **For tool/function calling:** register the eleven **Chat Completions-style function definitions** in [`TOOL_DEFINITIONS.json`](TOOL_DEFINITIONS.json) with your LLM provider (adapt the outer JSON shape if your provider uses a different tool schema); implement each tool call by dispatching its `name` and `arguments` through [`orchestrator_bridge.py`](orchestrator_bridge.py). Registration does **not** run the function by itself.
2. **Install the Python runtime:** `python -m pip install -e .` from the project directory. Requires Python >=3.10 and Pydantic 2.x.
3. **Call locally:** `execute_tool("normalize_oxygen", {"value": 21, "unit": "percent"})`, importing `execute_tool` from `orchestrator_bridge`.
4. **Interpret the result:** `status="success"` means only that the **named calculation** completed. Read `model_scope`, `assumptions`, `limitations`, `warnings`, and `errors` before summarizing. Handle `status="error"` rather than guessing missing values.

CLI test (run from the project root):

```bash
echo '{"name":"normalize_oxygen","arguments":{"value":21,"unit":"percent"}}' | python orchestrator_bridge.py
```

Experiment-case example: [`examples/case_single_droplet.json`](examples/case_single_droplet.json), **synthetic**. Pass its entire JSON object as `case` to `inspect_experiment_case`; optionally set `target="droplet_d2_baseline"`. The output reports `illustrative_only`, **not** predictive availability. The canonical case structure is in [`schemas/experiment_case.schema.json`](schemas/experiment_case.schema.json).

## New Phase 1 prediction-gate example

```json
{"name":"list_prediction_models","arguments":{}}
```

```json
{"name":"assess_model_applicability","arguments":{"case":{ "...": "complete schema-compliant ExperimentCase" },"model_id":"idealized_constant_K_d2_law"}}
```

The second snippet is illustrative; replace the `case` placeholder with the **entire** record from `examples/case_single_droplet.json` (synthetic), or use the runnable `examples/prediction_gate_request.json`.

**Required interpretation:** `status="success"` means the GATE ran. It does not mean the model was approved. Read `applicability.decision`, `missing_inputs`, `out_of_domain`, `reasoning`, `domain_of_validity`, `unmodeled_physics`, `confidence_statement`, and `safety_notice`. All real predictors remain blocked/unimplemented. The only possible `research_only` result permits separately performed idealized d² arithmetic; it is NOT a model prediction or fire certification.

Read **[`scientific_tools/prediction/README.md`](scientific_tools/prediction/README.md)** for an exact decision guide, Python examples, directory explanations, and response field meanings. Schemas are in `schemas/prediction_*.schema.json`; model validation records currently list zero held-out runs.

The toolkit still has **no empirically validated predictor**, NASA PSI importer, investigation-search engine, or AI research summarizer. See [`PREDICTION_ARCHITECTURE.md`](PREDICTION_ARCHITECTURE.md) for the future prediction phase.

**For upload choices**, read [`UPLOAD_GUIDE.md`](UPLOAD_GUIDE.md). For more detail on current scientific scope read [`README.md`](README.md).
