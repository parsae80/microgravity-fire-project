## 0.3.1 — Prediction Phase 1: gatekeeping only

- Added `scientific_tools/prediction/` with immutable registered model specifications, explicit **unvalidated** evidence records, a strict domain/applicability assessment, and future output schemas.
- Added two LLM-callable functions: `list_prediction_models` and `assess_model_applicability` through the allow-listed dispatcher; did **not** add any prediction execution capability.
- Added example request/response, generated JSON schemas, gatekeeper tests, and a dedicated `prediction/README.md`.
- Preserved the original nine orchestrator tools and prior `scientific_tools.applicability` API.
- No NASA data imported, no held-out model validation, and no fire/safety prediction approved.

# Changelog

## [0.3.0] — 2026-11-14
- Adds strict, immutable experiment-case, quantities, provenance and applicability modules.
- Adds three **synthetic** case fixtures and machine-readable JSON Schema.
- Hardens `ScientificResult`: success needs a result, errors need explanation, no NaN/infinite output.
- Adds project metadata, CI test matrix, property tests, and scientific-scope documentation.
- Maintains the existing eight numerical functions and their return fields; adds `software_version`.
- **Does not** add a validated fire/flame predictor or real NASA experimental observation data.

## [0.2.0] — Source ZIP
- Initial input utilities, idealized d² law and 101 regression tests.
