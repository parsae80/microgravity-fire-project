# Scientific PSI CSV ingestion contract

## Input directory

`data/nasa_psi/experiments/cleaned/*.csv` (written from `data/nasa_psi/experiments/raw/` by `python -m backend.data.psi_import`). Multiple files are loaded into one experiment table. The repository ships cleaned tables for every supported investigation. Each investigation has its own converter in `backend/data/psi_import.py`; a new PSI table needs a new converter there (raw tables such as STDCE-1 and PSI-142/181 have none yet). Any table written to `cleaned/` must follow the contract below.

### Required stable identifiers

- `investigation_id`: must match catalogue where possible (FLEX, FLEX-2, CFI, BASS, BASS-II, SPICE, SLICE, Saffire-I/II/III, ACME-BRE, ACME-CFI-G, ACME-E-FIELD, SAME, SAME-R, DAFT, DAFT-2).
- `test_id`: unique within an investigation.
- `source_ref`: actual retrievable citation, URL, or source identifier tied to the underlying measurement, not an invented placeholder.
- `series_id`: recommended independent measurement series for group-disjoint model validation.

Records lacking `test_id`/`investigation_id` are omitted. Duplicate investigation/test pairs are logged and only the first retained; manually resolve scientific conflicts.

### Canonical test fields

| Name | Definition / required semantics |
| --- | --- |
| `x_o2`, `x_co2`, `x_he`, `x_n2`, `x_ar`, `x_xe` | Mole fractions in [0,1] |
| `burner_x_o2` / `burner_x_o2_pct` | Burner-supplied oxygen fraction; NEVER substitute for ambient `x_o2` |
| `ambient_x_o2` | Explicit ambient oxygen fraction for burner-supplied experiments, when verified |
| `pressure_kpa` | Total pressure in kilopascals |
| `pressure_psi` or `pressure_atm` | Alternative input pressure units, converted explicitly when `pressure_kpa` missing |
| `x_o2_pct`, etc. | Explicit percent-named alternatives; divided by 100 ONLY if fraction field absent |
| `gravity_g` | Acceleration relative to Earth g; nonnegative |
| `fuel_name`, `flow_cm_s`, `flow_direction`, `d0_mm` | Initial conditions |
| `thickness_mm`, `density_kg_m3` | Initial sample geometry/material data |
| `outcome_burned`, `outcome_extinguished` | Binary measured outcomes (0/1) |
| `k_mm2_s`, `spread_rate_mm_s` | Measured target values, nonnegative |
| `oxygen_location` | `ambient` or `burner_supplied`; registry identifies CFI-G burner oxygen |

For burner-supplied rows (including ACME-CFI-G), ambiguous `x_o2` is cleared unless an explicit `ambient_x_o2` column distinguishes it. The burner fuel-stream fraction is `burner_x_o2` and is NEVER mixed into the habitat ambient O2 field. This action is logged.

Always report unknown measurements as **missing**. `x_o2=21` is **invalid**, not automatically interpreted as 21%; input must use `x_o2_pct=21` or `x_o2=0.21`. Unreasonable values are replaced with missing data and logged under `/api/provenance`.

### Provenance guarantees and caveats

1. The loader logs which files were read, unit conversions, rejected values, unknown investigation IDs, duplicate identifiers and microgravity inference.
2. For ISS/Cygnus metadata, missing `gravity_g` is approximated as 0 with an explicit `inferred_microgravity` audit entry; this is **not** a direct accelerometer measurement.
3. Registry-derived `family`, `hardware`, `platform`, `material_class`, `fuel_phase`, `oxygen_location` are categorical metadata from the challenge summary and should be checked against source-specific PSI metadata.
4. No missing numerical observations are imputed for model training.
5. Burner-supplied oxygen (ACME-CFI-G) is deliberately excluded from ambient O2/pressure envelope and ambient-only model training.
6. The static registry lacks complete verified objectives, sensor descriptions and source links; curate those when official PSI pages become available.

## Training constraints

`python -m backend.models.train` trains **only** sourced (`source_ref` present), complete, ambient microgravity rows (`gravity_g <= 0.05`). Minimum: 12 usable rows and at least 3 independent groups. Models are split into disjoint train/calibration/evaluation groups (using `series_id` or `investigation_id`).

Current baseline: raw initial-condition LogisticRegression or Ridge, with held-out residual split-conformal uncertainty. The code does **not** yet implement the originally proposed physics-feature ablation/GroupKFold sweep or independently validated physics baseline, and does not assert certification. It refuses out-of-coverage model predictions.

Never include outcomes, sensor measurements taken after ignition, or other label-leaking features as model inputs. Verify units and sources before training.
