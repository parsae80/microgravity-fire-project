## v0.4.0 — prediction-adjacent tools and independent routing

- Standardized outcomes for new scientific tools, keeping old tool contracts compatible.
- Implemented Gr/Re/Ri diagnostics, conservative cool-flame observation matching, and coefficient transfer assessment.
- Added a backend-loaded, versioned evidence bundle and case-to-tool adapters; no real NASA observations included.
- Updated model registry and gate with `defer_to_tool` for independently checked nonpredictive tools.
- Added input/output JSON schemas, tool definitions, examples and regression tests.
- No flame/spacecraft-risk predictor or experimental model validation was added.

## 0.3.2 — Applicability-gate scientific safeguards

- Require independently recorded matching conditions for each d² coefficient: fuel identity, initial diameter, support, absolute pressure, temperature, complete gas mixture, flow, gravity and post-transient hot-flame fit. Missing information blocks arithmetic eligibility.
- Distinguish missing from invalid coefficients, reject blank source IDs, and fail closed on unsupported model statuses.
- Keep exact-zero flow and the size-blind ≤1e-3 g0 rule as explicit conservative conventions; document unmodeled soot, support effects and buoyancy scaling.
- NFC-normalize input-case hashes; derive dataset disclaimers from per-model evidence records; add regression tests and revised schemas/examples.
- No calibrated flame prediction or spacecraft safety approval is added.

## 0.3.1 — Prediction Phase 1: gatekeeping only

- Added `scientific_tools/prediction/` with immutable registered model specifications, explicit **unvalidated** evidence records, a strict domain/applicability assessment, and future output schemas.
- Added two LLM-callable functions: `list_prediction_models` and `assess_model_applicability` through the allow-listed dispatcher; did **not** add any prediction execution capability.
- Added example request/response, generated JSON schemas, gatekeeper tests, and a dedicated `prediction/README.md`.
- Preserved the original nine orchestrator tools and prior `scientific_tools.applicability` API.
- No NASA data imported, no held-out model validation, and no fire/safety prediction approved.

# Changelog

## 0.4.1 — Flow opt-in and gate consolidation

- Constant-K gate defaults to exact zero flow; explicit opt-in up to 0.01 m/s with mandatory uncertainty warning and matching coefficient flow/direction.
- Legacy target-based gate delegates to the canonical model-ID gate and is deprecated.
- Clarified Gr/Re/Ri as numerical diagnostics and documented empty-by-default NASA evidence bundle.
- Updated orchestrator schemas, tool descriptions and regression tests.


## [0.3.0] — 2026-11-14
- Adds strict, immutable experiment-case, quantities, provenance and applicability modules.
- Adds three **synthetic** case fixtures and machine-readable JSON Schema.
- Hardens `ScientificResult`: success needs a result, errors need explanation, no NaN/infinite output.
- Adds project metadata, CI test matrix, property tests, and scientific-scope documentation.
- Maintains the existing eight numerical functions and their return fields; adds `software_version`.
- **Does not** add a validated fire/flame predictor or real NASA experimental observation data.

## [0.2.0] — Source ZIP
- Initial input utilities, idealized d² law and 101 regression tests.
