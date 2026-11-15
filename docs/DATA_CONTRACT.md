# Uploaded data contract

## Accepted input

- `.csv`, `.tsv`, `.txt` (delimited tabular files), `.json` (array of flat row objects, or `{ "rows": [...] }`).
- Browser memory only. Per-file guardrails: **24 MiB** and **150,000 data rows**, 300 columns. No background server upload.
- Column names, data values, and metadata originate from the uploaded file. Duplicate column headers get stable suffixes; incomplete records get empty fields and a warning.
- Numeric fields accept decimal/scientific notation; invalid values, `NaN`, `Infinity`, percent strings, and nonnumeric text are not silently coerced.

## Two common upload patterns

**One file:** each row can identify its experiment/test with `test_id`; if multiple rows have the same `test_id` and a valid time column, they can be plotted as one telemetry sequence. The conditions plot uses the **first valid X/Y record** for that test and warns if conditions change within it.

**Two files:** conditions file contains one row (or multiple rows) per test; telemetry file contains time-series measurements and the same exact test ID values. Pick both files in the dropdowns, then map the test IDs and time column. Matching is literal string equality, preserving leading zeros.

No test IDs? The condition plot can still show individual uploaded rows as records, but the explorer **will not invent an association with telemetry**. Add or map real test identifiers to link time series.

## Suggested columns (not required)

| Semantic role | Example headers |
| --- | --- |
| Test ID | `test_id`, `experiment_id`, `run_id` |
| Time | `time_s`, `elapsed_time_s`, `timestamp` |
| Pressure | `pressure_kpa`, `pressure_psi`, `chamber_pressure_kpa` |
| Oxygen | `x_o2`, `oxygen_mole_fraction`, `oxygen_pct` |
| Flow | `flow_cm_s`, `airflow_speed` |
| Flame spread | `spread_rate_mm_s`, `flame_spread` |
| Fuel | `fuel_name`, `fuel_type` |
| Regime | `regime`, `combustion_regime` |
| Source | `source_ref`, `doi`, `psi_id` |
| Oxygen source | `oxygen_location` (ambient vs burner-supplied) |

The experiment-type dropdown only changes suggested mappings. **It does not assert any of these columns exist in a particular NASA dataset.** Correct the mappings to match the actual uploaded schema.

## Numerical interpretation and scientific limits

- X/Y/Z are plotted exactly as supplied; the UI does not infer oxygen percentage/fraction conversions or convert pressures.
- Only original uploaded regime labels are displayed. If absent, all values are `Unknown / Unclassified`. Unrecognized labels are shown verbatim.
- Per-test metadata are the original fields of the selected uploaded record, not a generated synthesis.
- If no aligned, recorded time series exists, the module shows **Telemetry Log Unavailable / Parametric Only**, leaving the parameter plot intact.
- Dates: a time column must contain numeric values or timezone-qualified ISO-8601 timestamps (e.g. `2026-11-14T09:00:00Z`). Mixed types are rejected as a time series.
- Detection rule: for consecutive valid values with strictly increasing time, `absolute(value_i - value_{i-1}) / (time_i - time_{i-1}) > threshold` marks the *actual measured point*. ISO dates use seconds; numeric times use the input's unit.
- This detection does not verify physical instability, oscillation, flame extinction, or sensor calibration.
- A valid third numeric value is mandatory for each 3D point; missing Z rows are excluded and counted.
- 2D plot uses WebGL `scattergl`; time-series display uses min/max-preserving downsampling to avoid heavy redraws, while anomaly checks use all recorded samples.
- No sensor data are generated, interpolated, or predicted.

## NASA reference catalog

NASA PSI combustion catalog labels are descriptive only. See README for official references. This component does not verify, retrieve, store, or host NASA experiment files and it does not associate uploaded files with official NASA test records.
