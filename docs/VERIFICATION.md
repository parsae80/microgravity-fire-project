# Verification checklist

## Static and unit checks

Applies to the telemetry explorer module described in [INTEGRATION.md](INTEGRATION.md). From the repository root, run:

```bash
bash scripts/test_telemetry.sh
```

From `frontend/` run:

```bash
npx tsc --noEmit
npm run dev
```

The unit suite verifies CSV quoting/multiline parsing, JSON, exact test-ID joins, absence of fictional telemetry for unmatched IDs, missing regimes, gravity-independent condition plotting, deterministic anomaly thresholds, and min/max downsampling.

## Manual browser checks

1. Open existing dashboard and switch to Telemetry Analysis. All other tabs and existing AI chat should remain functional.
2. With no uploads, charts should be absent, and the module should say it is awaiting uploaded data.
3. Upload a real CSV, choose BASS, verify suggestions and that only columns in the file appear. No NASA remote fetch should occur.
4. Map X and Y numeric columns and click a test marker: the selected record must show the actual original fields.
5. Map a regime column: color follows the actual uploaded label. Unmapped regime must be `Unknown / Unclassified`.
6. Use two files with matching test IDs and numeric time to test synchronized thermal, pressure, and oxygen channels; select a different test and verify chart data change.
7. Remove the time mapping or use an unmatched ID: parametric-only message must appear. No synthetic traces.
8. Turn on anomaly detection, enter a positive threshold, and confirm markers are added to recorded points only. With detection off, none are added.
9. Try 3D without a mapped numerical Z column: it must be disabled. With a valid Z column, 3D should not fabricate missing values.
10. Test on mobile width and with operating system reduced-motion enabled; playback must be disabled under reduced motion.
11. In DevTools Network, confirm the new explorer does not call NASA PSI, `/api/telemetry`, or your backend.
12. Confirm files with 24+ MiB or >150k rows are rejected with visible errors rather than freezing indefinitely.

## Known limitations

- This is a frontend-only feature module; the exact current `TelemetryAnalyzer.tsx` and `Plot.tsx` were not supplied, so automatic replacement of those unknown files is intentionally avoided.
- Full browser rendering could not be tested against your actual Next.js app from this artifact environment.
- CSV parsing happens in the main browser thread, with size/row guards; very large datasets need a worker or server-side ingestion in a later iteration.
- Crosshairs and zoom are synchronized, but the browser does not request fake real-time telemetry. Replay advances through already recorded points.
- Regime labels and reported outcomes are user-provided text; this module does not verify claims against NASA's catalog.
