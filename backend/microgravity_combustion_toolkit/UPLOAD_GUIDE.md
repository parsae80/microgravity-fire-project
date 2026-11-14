# Which files should I upload to my LLM orchestrator?

The answer depends on whether the LLM can only **read documents** or can **execute registered tools**. Uploading Python files to a model's knowledge base alone does not make those functions callable.

## Option A — LLM knowledge/files only (for understanding/routing)

Upload the files below to the orchestrator's **knowledge/document** area:

1. `README_FOR_ORCHESTRATOR.md` — **first / most important**: what each tool does, when to call it, when not to call it, units and restrictions.
2. `TOOL_DEFINITIONS.json` — exact tool names, descriptions and JSON argument schemas (Chat Completions-style; adapt to your provider if necessary).
3. `scientific_tools/prediction/README.md` — the new two-tool selection guide, refusal rules, units, and examples.
4. `schemas/experiment_case.schema.json` — what a valid complete experiment looks like.
5. `schemas/prediction_applicability.schema.json` — gate output contract, and optionally `schemas/prediction_model.schema.json` and `schemas/prediction_validation_record.schema.json`.
6. `examples/case_single_droplet.json` — a **synthetic** example; not a NASA run.
7. `examples/prediction_gate_request.json` — fully formed orchestrator call using a synthetic case.
8. `PREDICTION_ARCHITECTURE.md` — optional, for questions about future prediction.
9. `README.md` — optional, for deeper details, examples and scientific limitations.

A prepared subset is in `microgravity_phase1_orchestrator_docs.zip` (provided separately). If you can upload **only one file**, use `README_FOR_ORCHESTRATOR.md`. This mode allows the LLM to **understand** the functions, not run Python.

## Option B — LLM can select actual executable functions

In addition to the document/context files above, deploy these on the **tool-execution host** (not just in the model's knowledge base):

- `orchestrator_bridge.py` — the allow-listed dispatcher. The name the LLM selects maps to an actual Python function here.
- `scientific_tools/` — **entire package directory** (`__init__.py`, `_checks.py`, `models.py`, `pressure.py`, `oxygen.py`, `gravity.py`, `atmosphere.py`, `droplet.py`, `validation.py`, `quantities.py`, `provenance.py`, `cases.py`, `applicability.py`, and the `prediction/` package with its registry, validation records, contracts and gate). **Do not upload just one utility module**: they share imports.
- `pyproject.toml` — install requirements (`pydantic>=2.6,<3` and Python >=3.10).
- `TOOL_DEFINITIONS.json` — register as callable function specifications in your LLM provider and connect name+arguments to `execute_tool`.

Optional to deploy: `schemas/experiment_case.schema.json`, `examples/case_*.json` for demos, and `tests/` for verification. `README.md`, `README_FOR_ORCHESTRATOR.md` and `PREDICTION_ARCHITECTURE.md` should be used as orchestrator instructions/context, not executable code.

From the project root:

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
python -c 'from orchestrator_bridge import execute_tool; print(execute_tool("normalize_oxygen", {"value": 21, "unit": "percent"}))'
```

## Routing instructions to paste into the orchestrator's system/developer prompt

> You have eleven registered microgravity-combustion scientific tools documented in README_FOR_ORCHESTRATOR.md and TOOL_DEFINITIONS.json (nine legacy utilities/case inspection functions plus two prediction gate/catalog functions). Select a tool only when its exact bounded calculation or validation matches the user question. Before offering any future prediction, discover an exact model_id and run assess_model_applicability with a COMPLETE ExperimentCase. If the gate returns blocked, do not predict; research_only means mathematical baseline only, never safety approval. Enforce explicit units and require user-supplied coefficients. Never fabricate inputs. Never interpret unit conversion, oxygen partial pressure, gravity labels, or d²-law outputs as ignition, fire-spread, flame-extinction, suppression, or crew-safety predictions. For investigation findings, use separately retrieved and cited source evidence. When tools report errors, uncertainty, or unsupported applicability, say so. Synthetic examples are not NASA measurements.

## Not yet available, even after upload

- NASA PSI search/ingestion and retrieval-grounded summaries
- Web dashboard, relevance ranking and dataset export
- Real validated flame or material-flammability prediction
- Suppressant effectiveness or spacecraft fire-risk prediction

For these tasks, the orchestrator should **route to other separately implemented tools**, or explain that the requested feature is unavailable. Do **not** invent tool names or results.


## Prediction Phase 1 — which modules go where?

**For reading/knowledge:** prioritize `README_FOR_ORCHESTRATOR.md`, `scientific_tools/prediction/README.md`, `TOOL_DEFINITIONS.json`, and the relevant JSON schemas and synthetic request example. These explain why a model is blocked versus eligible for illustrative arithmetic.

**For execution:** the host must have `orchestrator_bridge.py`, the **entire** `scientific_tools/` directory, `pyproject.toml`, and Pydantic 2.x. Register `list_prediction_models` and `assess_model_applicability` alongside the legacy nine functions. The new bridge imports from `scientific_tools.prediction`, whose modules are `registry.py`, `validation_registry.py`, `applicability.py`, and `contracts.py`.

**No LLM uploads can change a model's validation status.** Only trusted application developers should update the code-reviewed registry after obtaining independent validation. Never expose arbitrary Python execution, file-write access, or a model-registration tool to the LLM.
