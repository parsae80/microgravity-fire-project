# What to upload to an LLM orchestrator

**Knowledge / instructions:** `README_FOR_ORCHESTRATOR.md`, `scientific_tools/prediction/README.md`, and `TOOL_DEFINITIONS.json`. Add `schemas/prediction_*.schema.json` if the platform accepts reference files. You do not need to upload every Python file as knowledge documents.

**Python execution environment:** install the **complete** project, including `scientific_tools/`, `orchestrator_bridge.py`, and `pyproject.toml`. Use the tool definitions for function-calling and map each call to `execute_tool(name, arguments)`.

**Legacy API:** `inspect_experiment_case(case)` validates; its `target` argument is deprecated. New model checks use `assess_model_applicability(case, model_id)`.

**Experimental data:** after you normalize and review your real dataset, save it as an evidence bundle following `schemas/prediction_evidence_bundle.schema.json`. The application loads it with `load_evidence_bundle(path)` and passes `evidence_bundle=bundle` to tool calls. Do not allow the LLM to choose a filesystem path or upload invented evidence as a function argument.

**Install and test:**

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
```

The ZIP has short relative paths and no extra parent folder. Extract it into an empty, short directory such as `C:\mgc\` to avoid Windows path-length issues.
