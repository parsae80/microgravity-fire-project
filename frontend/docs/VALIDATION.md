# Validation and rollout checklist

## Checks completed during authoring

- Extracted and inspected all relevant source files from the supplied `frontend.zip`.
- Checked the new and modified TypeScript/TSX source files using the TypeScript transpiler's syntax diagnostics.
- Independently type-checked the dependency-free `src/lib/experimentUpload.ts` using `tsc --strict`.
- Ran the included deterministic `npm run test:uploads` checks against a **clearly synthetic test fixture** (not NASA measurements): CSV parsing, quoted fields, duplicate-header errors, numeric precision, schema mapping, multi-sample experiment grouping, missing-test-ID local session grouping, and step-change detection.

**Not verified at authoring time:** full `npm run typecheck`, `npm run build`, and browser/UI/Plotly interactions. These have since been run in the repository: `npm run typecheck` passes and the standalone `npm run build` serves the app. Browser/UI/Plotly interactions remain manual checks; do not treat the above as full application certification.

## Required machine checks

```bash
./setup.sh frontend      # from the repository root; or: cd frontend && npm install
cd frontend
npm run typecheck
npm run test:uploads
npm run build
npm run dev
```

With the backend running in a separate terminal:

```bash
curl -i http://127.0.0.1:8000/api/health
curl -i http://127.0.0.1:3000/api/habitats
```

## Manual test scenarios

1. Select each of the four new workspaces and Methods & Data. Try legacy `?tab=` links.
2. Select `Detection` only and verify both Evidence Explorer and Mission Ranking reflect the same filter. Confirm habitat changes update ranking.
3. Verify no available backend records produces a clear empty/error state (no generated NASA numbers).
4. Enter an ambient O₂ filter and verify burner-supplied investigations are not misrepresented as ambient data.
5. Upload a small CSV with `test_id,time_s,x_o2,pressure_kpa,temperature_C,regime`. Confirm mapped fields and one point per test.
6. Upload a CSV containing no time column; select a point. Check literal **Telemetry Log Unavailable / Parametric Only**.
7. Upload a time-series without a test-ID column. The UI should group it as one unnamed local session, explicitly without a verified ID.
8. Try quoted CSV with commas, JSON arrays, empty cells, and invalid/oversized files. No generated numeric zeros should replace null values.
9. Select a point and zoom/time-hover across the telemetry charts. Test threshold detection and verify events are labeled as rule-based.
10. Open the Scenario Lab; verify CO₂/He what-if controls remain, envelope selections keep the shared sandbox inputs, and the flame visualizer remains illustrative.
11. Open Methods & Data; verify model cards/provenance and partial-gravity caveats.
12. Check mobile layout, keyboard focus, reduced-motion preference, and WebGL fallback.
13. Verify `/api/agent` still belongs to the teammate's work and no agent components were overwritten.

## Follow-up integration limitations

- Existing `InvestigationSummary` API does **not necessarily provide** sample shape/size or sensors/measurement lists. The code adds optional typed fields, but missing data is explicitly displayed as unavailable; the backend must provide sourced fields to make these filters useful.
- Ranking factors and numeric normalization belong to the backend. The UI shows a weighted estimate and warns if it differs from the backend score rather than silently redefining the scoring algorithm.
- Plotly `scatter3d` mode requires an uploaded numeric Z column; empty Z values are not fabricated.
- Large or production telemetry, scientific uncertainty/anomaly calibration, and advanced video visualization require additional data and scientific testing.
