# v0.4.0 — prediction tools

This is the **complete project**, merged from the original orchestrator-ready toolkit, the v0.3.1 intermediate changes and the v0.3.2 gate patch. Nothing from the previous scientific utility API was intentionally removed.

## Implemented

- Common structured outcomes for three independent prediction-adjacent engines.
- Grashof/Reynolds/Richardson calculations, with source-tagged gas properties, missing-input reports, and explicit undefined Ri at zero flow.
- Source-linked cool-flame observation matching. Unreviewed/synthetic observations and approximate-neighbor claims cannot establish experimental matches.
- Constant-K coefficient condition comparison plus optional **application-reviewed** transfer windows. Requires tracked gas species, bounded conditions, and disjoint calibration/held-out run IDs; the code does not independently verify the source's scientific claims.
- A local versioned JSON `EvidenceBundle` loader and experiment-case adapters. The actual experimental dataset is **not included in the uploads**; an operator must map and review it first.
- Updated model gate: `research_only` for eligible constant-K arithmetic, `defer_to_tool` for runnable nonpredictive tools, and `blocked` for unsupported predictors.
- New orchestrator function definitions and schemas, examples, and regression tests.

## Important limits

None of these functions predicts ignition, flame spread, suppression, extinction, or spacecraft fire safety. No NASA dataset was imported, no validation windows were established from real experimental observations, and no model was promoted to validated prediction. All example input values are synthetic.

## Install

Extract the ZIP **into a new short folder**, e.g. `C:\mgc\`. There is no extra parent directory inside the archive.

```bash
python -m pip install -e ".[dev]"
python -m pytest -q
```

For LLM integration, start with `README_FOR_ORCHESTRATOR.md`, `TOOL_DEFINITIONS.json`, and `scientific_tools/prediction/README.md`. Attach the real reviewed evidence bundle **server-side**, never as user or LLM tool arguments. See `UPLOAD_GUIDE.md`.

## Compatibility note

Existing cases still parse under the extended case schema. For the conservative original d² gate, `d2_coefficient.coefficient_conditions.gas_composition_location` must now be provided and match the target; missing metadata blocks arithmetic. The new gate decision `defer_to_tool` is a nonpredictive routing signal and does not certify applicability or safety.
