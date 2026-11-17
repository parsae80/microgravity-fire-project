# Integrating with the *existing* Telemetry Analysis tab

> **Status:** `TelemetryExplorer` (`frontend/src/components/telemetry-explorer/`) is in the repository but not mounted in any page. The old `telemetry` tab link now opens the “Data for modeling” workspace (`ExperimentalDataLab.tsx`), and `TelemetryAnalyzer.tsx` is at `frontend/src/components/TelemetryAnalyzer.tsx`. The steps below still describe how to mount the explorer.

The latest version of your `frontend/src/components/dashboard/TelemetryAnalyzer.tsx` was not supplied. To preserve its existing upload workflow, analysis controls, and API expectations, this patch does **not** replace it. Use one of the approaches below. No `backend/` or `ai_engine/` files are altered.

## Option A (most conservative): add the explorer under the existing controls

Find the JSX in the component that renders the Telemetry Analysis tab (usually `TelemetryAnalyzer.tsx` or `frontend/src/app/dashboard/page.tsx`). Add:

```tsx
import TelemetryExplorer from '@/components/telemetry-explorer/TelemetryExplorer'
```

And **inside the existing tab's JSX**, below the current upload/analysis UI:

```tsx
<TelemetryExplorer />
```

The new explorer has an independent local upload input and does not touch the existing controls, API calls, or dashboards. This is the safest option when the current upload code is unknown.

## Option B (preferred if you already retain the chosen File objects)

If your existing upload control keeps `File[]` in state, pass the files to the new component and hide its own uploader:

```tsx
<TelemetryExplorer files={uploadedFiles} hideUpload />
```

If the old control holds one `File | null`, pass `uploadedFile ? [uploadedFile] : []` (memoize that array to avoid repeated parsing). The new explorer will derive its own plots from that same user-uploaded data. This preserves one consistent upload workflow.

## Why not overwrite the existing TelemetryAnalyzer?

The old module may perform other analysis or use `api.ts` to call `/api/telemetry`. Without its actual source, replacing it would risk deleting existing features. The new explorer is **client-side only**: no calls to `/api/telemetry`, no NASA downloads, no dependence on backend availability. Integrate it alongside existing functionality, or share the selected File objects via props.

## Plotly adapter

The package reuses the same existing libraries: `react-plotly.js/factory` + `plotly.js-dist-min`, wrapped by `LazyPlot.tsx` so Next.js does not render WebGL on the server. Your established `Plot.tsx` component's interface was not supplied. If it already supports `data`, `layout`, `onClick`, `onHover`, and `onRelayout` props, you can replace just the contents of `LazyPlot.tsx` with an import of your wrapper without changing the scientific code.

## Verify

```bash
cd frontend
npx tsc --noEmit
npm run dev
```

Open the page where you mounted the explorer (`/dashboard?tab=telemetry` redirects to `?tab=data`).

Upload a CSV with real data. Map columns, click a marker, and verify it shows the uploaded original fields. If your selected dataset has time-series readings, link the ID and time columns and inspect the charts.
