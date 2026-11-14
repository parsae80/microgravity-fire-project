# Where to add the prediction phase

**Do not put a generic `predict_fire()` inside `pressure.py`, `gravity.py`, or `applicability.py`.** Those modules perform unit conversion, operational categorization and gatekeeping. Likewise, ranking NASA investigations is not predicting ignition/extinction/fire safety.

## Proposed dependency graph

```text
PSI real datasets (licensing, checksums, run IDs)
         |
         v
scientific_tools/io/psi.py  --> curated, source-linked experiment records
         |
         v
scientific_tools/cases.py + quantities.py + provenance.py
         |                            |
         v                            v
scientific_tools/properties.py   scientific_tools/applicability.py
         |                            |
         +--------------+-------------+
                        v
scientific_tools/prediction/
    contracts.py          # Phase 1 assessment + constrained future PredictionResult
    registry.py           # Phase 1 fixed candidate inventory and scope
    validation_registry.py # Phase 1 explicit lack of independent validation
    applicability.py      # Phase 1 fail-closed model gate
    droplet_history.py    # first *future* bounded K(t) / diffusion baseline
    validation.py         # held-out datasets, RMSE/MAE, coverage, domain evidence
    inference.py          # refuses unsupported / outside-domain requests
                        |
                        v
API /predict (only after validation) -----> dashboard /models

SEPARATELY: PSI metadata -> investigation_catalog -> relevance_ranking -> web dashboard
                        |                      |
                        +--> grounded retrieval + cited SI explanation
```

## Four strict prediction stages

**Stage 0 — Implemented (v0.3.0).** Real quantities and cases, references/observations, an explicitly idealized *caller-provided* d² relation, and applicability routing. No empirical predictions. The synthetic sample rate K is a teaching fixture only.

**Stage 1A — Implemented (v0.3.1): model gate and contract.** `scientific_tools/prediction/` includes a registry, no-validation evidence records, a strict applicability report, and a future prediction result schema. No flame predictor or NASA data are included.

**Stage 1B — Future: evidence and diagnostics.** Read actual FLEX-series data (if accessible and permitted), compare measured droplet-diameter histories and the d² arithmetic baseline. Report residuals and signed bias, not fire risk. Record fuel, mixture, pressure, T, support, residual acceleration, flow and measured observables for each run. Do not infer cool-flame absence from visible extinction.

**Stage 2 — Bounded droplet observable prediction.** Implement `prediction/droplet_history.py` only after condition-specific properties/coefficient provenance and a held-out validation set exist. Output *diameter-versus-time* with error bands and an explicit domain. A burning-time formula is not an extinction predictor, and an extinction label is not a cool-flame label.

**Stage 3 — Specialized fire research models.** Branch into independent `prediction/solid_flame_spread.py`, `prediction/smoke_aerosols.py`, and `prediction/extinction_chemistry.py` families only as real comparable data become available. Each needs separate physical assumptions, uncertainty, independent benchmarks and applicability checks. Do not plug a droplet coefficient into solid spread, or infer suppressant efficacy from simple O2 partial pressure.

## PredictionResult contract (schema shipped in v0.3.1; executable predictors not shipped)

```json
{
  "model_id": "named-model",
  "model_version": "semver",
  "target_observable": "droplet_diameter_m",
  "values": [],
  "units": {},
  "input_case_id": "verified-case-id",
  "status": "validated_in_domain | illustrative | unsupported",
  "validated_domain": {},
  "validation_summary": {"dataset_ids": [], "holdout_by_run": true, "MAE": null, "RMSE": null},
  "uncertainty": {"method": "not_estimated", "intervals": null},
  "provenance": {"source_ids": [], "code_version": "..."},
  "limitations": []
}
```

The current Pydantic `PredictionResult` contract **does not permit** `validated_in_domain` at all. A future reviewed release may introduce that status only after independent, model-specific validation. Experimental runs belong in held-out groups; splitting adjacent samples from the same run across training/test is data leakage. Inference must reject novel fuel or temperature/pressure/flow/gravity regimes outside the validation envelope.

## Recommendation for the NASA challenge

**Make evidence retrieval, investigation relevance ranking and clear interactive comparisons the first deliverable.** The challenge expressly asks for data usable by future predictive models; a research-grade general flammability predictor is not the fastest or most defensible path to its objectives. A distinct future `/models` tab may show an explicitly labeled illustrative d² curve, but it must not be presented as astronaut fire-safety guidance.

For the current tool-selection and refusal behavior see `scientific_tools/prediction/README.md`.
