# Flame in Freefall — frontend

Next.js 14 (React 18, TypeScript, Tailwind CSS, Three.js / React Three Fiber, Plotly, GSAP, Zustand). It contains the cinematic story page, the dashboard workspaces and the global chat widget, which calls the backend's `POST /api/agent`.

## Getting started

From the repository root, `./setup.sh frontend` installs dependencies and `./dev.sh` starts the frontend together with the backend. Or, by hand:

```bash
cd frontend
npm install
npm run dev            # http://localhost:3000
```

Checks: `npm run typecheck`, `npm run test:uploads`, `npm run test:api`, `npm run build`.

### Where the browser sends API calls

- **Default (no `NEXT_PUBLIC_API_BASE`):** same-origin `/api/*`. `next.config.mjs` forwards these to `API_PROXY_TARGET`, defaulting to `http://127.0.0.1:8000` **on the Next.js host**. This is what `./dev.sh` uses; no `.env.local` is needed.
- **`NEXT_PUBLIC_API_BASE` set:** the browser calls that URL directly (see `.env.local.example`). The backend's `FRONTEND_ORIGINS` must then allow the frontend's origin. The value is built into the bundle, so restart `npm run dev` or rebuild after changing it.

### Production build and Docker

`next.config.mjs` sets `output: 'standalone'`. `npm run build` produces `.next/standalone/server.js`; run it with `node .next/standalone/server.js` after copying `.next/static` to `.next/standalone/.next/static` (`npm start` still works but prints a warning). The `Dockerfile` does this and listens on `$PORT` (default 8080). It takes the backend URL as a build argument:

```bash
docker build --build-arg NEXT_PUBLIC_API_BASE=http://localhost:8000 -t freefall-frontend .
```

Without the argument it uses the team's Cloud Run backend. `docker compose up --build` from the repository root builds it for `localhost`.

## Dashboard tabs

Open `/dashboard?tab=evidence` (Investigations), `?tab=systems` (Fire-safety insights), `?tab=ranking` (Mission relevance), `?tab=data` (Data for modeling), `?tab=scenario` (Fire scenarios) or `?tab=methods` (Methods & sources). Older links (`explore`, `envelope`, `sandbox`, `telemetry`, `visualizer`, `models`) open their replacement workspace. Individual Scenario Lab subviews are contained within its workspace.

## Workspaces

- **Evidence Explorer** (`src/components/workspaces/EvidenceExplorer.tsx`): catalog data, sourced metadata filters, evidence gaps, side-by-side investigation comparison, and an optional existing backend *test-level* controlled comparison.
- **Fire-safety insights** (`SafetySystems.tsx`, `SafetyEvidence.tsx`): prevention, detection and suppression findings from `/api/safety-evidence`, including 0 g vs 1 g bounds.
- **Mission Ranking** (`MissionRanking.tsx`): existing `api.rank()`, five adjustable factors, breakdown bars, explanatory formula, warnings when backend score and displayed weighted interpretation differ.
- **Scenario Lab** (`ScenarioLab.tsx`): composes the original `FireSandbox`, `HabitatEnvelope`, and `FlameScene3D` into one workspace using shared physics inputs. CO₂ and helium what-ifs remain in the sandbox. The explanation panel separates deterministic partial-pressure arithmetic from predictions/illustrations.
- **Experimental Data Lab** (`ExperimentalDataLab.tsx`): local CSV/TSV/JSON upload, investigation-type reference dropdown, editable column mapping, 2D/3D Plotly scatter, experiment selection, time-series grouping, synchronized cursors/ranges, and opt-in rule-based step-change detection. It can also load any cleaned NASA PSI table served by the backend (`/api/datasets`). The original `/api/telemetry` upload action remains accessible under an optional advanced panel (only if that endpoint exists).
- **Methods & Data** (`MethodsData.tsx`): existing `ModelCard` plus source/provenance/limitation reminders, accessible as secondary navigation.
- **SafetyFocusFilter**: one shared Prevention / Detection / Suppression filter across Evidence Explorer and Mission Ranking. Mission habitat remains shared globally.
- `src/lib/api.ts` now defaults to same-origin; `next.config.mjs` configures the FastAPI proxy.

## Data boundaries and limitations

- Data Lab charts use only the file you upload or the cleaned PSI table you pick from the backend. The investigation-type dropdown *suggests column mappings only*; it does not load data.
- Investigation summaries and mission rankings use the existing **configured backend** if it has loaded evidence. They are not substituted with uploaded Data Lab measurements.
- Missing material geometry, sensor lists, units, regime labels, and recorded telemetry remain explicitly unavailable. Investigation summaries may not expose per-test metadata; numerical ranges do not imply that arbitrary combinations were tested.
- The Data Lab detects numeric time/field columns heuristically; a researcher must confirm units and select appropriate variables. Series without supplied IDs are marked as one local session; this grouping is not an experiment provenance claim.
- Anomaly rule: a user-enabled absolute difference between adjacent recorded samples above a **user-supplied threshold**. It is neither a measured extinction event nor a scientifically validated instability classifier.
- Existing agent integration and legacy API contracts have deliberately not been changed. If your team's agent has a different request/response schema, coordinate that separately.
- WebGL flame visuals are illustrative; the physics-only arithmetic does not establish safety or suppression efficacy. Moon/Mars partial-gravity combustion data is not available in PSI.
- Client data limits: 10 MB / 40,000 rows. No truncation occurs silently. Your browser controls memory use and privacy for uploaded files.

## Files and architecture

See `docs/WIREFRAME.md`, `docs/COMPONENTS_AND_STATE.md`, and `docs/VALIDATION.md`.
