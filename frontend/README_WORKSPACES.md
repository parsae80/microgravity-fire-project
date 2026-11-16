# Flame in Freefall — Four-workspace frontend

This package is a **frontend-only** redesign of the uploaded Next.js 14 project. It keeps the original cinematic story, existing dashboard scientific components, Zustand state, global chat widget, and backend API client. No `backend/`, `backend/agent/`, or `ai_engine/` files are included.

## Getting started

```bash
cd frontend
cp .env.local.example .env.local  # check values; avoid replacing an intentional existing config
npm install
npm run typecheck
npm run test:uploads
npm run dev
```

The backend is separate (`uvicorn backend.main:app --port 8000` from the project root). By default, the browser calls same-origin `/api/*`; `next.config.mjs` forwards to `API_PROXY_TARGET`, defaulting to `http://127.0.0.1:8000` **on the Next.js host**. Clear old `NEXT_PUBLIC_API_BASE` values that point the browser to a remote machine's `localhost`. Restart Next.js after changing config or environment variables.

Open `/dashboard?tab=evidence`, `?tab=ranking`, `?tab=scenario`, `?tab=data`, or `?tab=methods`. Older links (`explore`, `envelope`, `sandbox`, `telemetry`, `visualizer`, `models`) open their replacement workspace. Individual Scenario Lab subviews are contained within its workspace.

## What changed

- **Evidence Explorer** (`src/components/workspaces/EvidenceExplorer.tsx`): catalog data, sourced metadata filters, evidence gaps, side-by-side investigation comparison, and an optional existing backend *test-level* controlled comparison.
- **Mission Ranking** (`MissionRanking.tsx`): existing `api.rank()`, five adjustable factors, breakdown bars, explanatory formula, warnings when backend score and displayed weighted interpretation differ.
- **Scenario Lab** (`ScenarioLab.tsx`): composes the original `FireSandbox`, `HabitatEnvelope`, and `FlameScene3D` into one workspace using shared physics inputs. CO₂ and helium what-ifs remain in the sandbox. The explanation panel separates deterministic partial-pressure arithmetic from predictions/illustrations.
- **Experimental Data Lab** (`ExperimentalDataLab.tsx`): local CSV/TSV/JSON upload, investigation-type reference dropdown, editable column mapping, 2D/3D Plotly scatter, experiment selection, time-series grouping, synchronized cursors/ranges, and opt-in rule-based step-change detection. **No uploaded measurement records are preloaded.** The original `/api/telemetry` upload action remains accessible under an optional advanced panel (only if that endpoint exists).
- **Methods & Data** (`MethodsData.tsx`): existing `ModelCard` plus source/provenance/limitation reminders, accessible as secondary navigation.
- **SafetyFocusFilter**: one shared Prevention / Detection / Suppression filter across Evidence Explorer and Mission Ranking. Mission habitat remains shared globally.
- `src/lib/api.ts` now defaults to same-origin; `next.config.mjs` configures the FastAPI proxy.

## Data boundaries and limitations

- Only the uploaded user's files drive Data Lab charts. NASA investigation names *suggest mappings only*; dropdown selection neither downloads nor claims to contain a dataset.
- Investigation summaries and mission rankings use the existing **configured backend** if it has loaded evidence. They are not substituted with uploaded Data Lab measurements.
- Missing material geometry, sensor lists, units, regime labels, and recorded telemetry remain explicitly unavailable. Investigation summaries may not expose per-test metadata; numerical ranges do not imply that arbitrary combinations were tested.
- The Data Lab detects numeric time/field columns heuristically; a researcher must confirm units and select appropriate variables. Series without supplied IDs are marked as one local session; this grouping is not an experiment provenance claim.
- Anomaly rule: a user-enabled absolute difference between adjacent recorded samples above a **user-supplied threshold**. It is neither a measured extinction event nor a scientifically validated instability classifier.
- Existing agent integration and legacy API contracts have deliberately not been changed. If your team's agent has a different request/response schema, coordinate that separately.
- WebGL flame visuals are illustrative; the physics-only arithmetic does not establish safety or suppression efficacy. Moon/Mars partial-gravity combustion data is not available in PSI.
- Client data limits: 10 MB / 40,000 rows. No truncation occurs silently. Your browser controls memory use and privacy for uploaded files.

## Files and architecture

See `docs/WIREFRAME.md`, `docs/COMPONENTS_AND_STATE.md`, and `docs/VALIDATION.md`.
