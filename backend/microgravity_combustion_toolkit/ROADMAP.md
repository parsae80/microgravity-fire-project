# Implementation roadmap: from validated calculations to defensible microgravity combustion modeling

## Scope and success criteria

**Target:** a research-grade, provenance-aware toolkit for *specific experimental configurations*, not one universal “flame in microgravity” formula. There are at least two materially different modeling tracks: isolated liquid droplets and solid materials (SoFIE). Start with one. **Recommended first target: isolated single-fuel droplet with well-characterized ambient gas and low forced flow**, because the geometry permits useful spherical/reduced-order models and the existing code already contains a droplet baseline. Avoid presenting this track as applicable to solid-fuel flame spread or ventilated spacecraft compartments.

No next tool should label a scenario *safe*, *unsafe*, *flammable*, or *extinguished* unless such a statement has a documented experimental domain and a separately reviewed model behind it.

## Prioritized tool sequence

| Phase | New tool / API (proposed) | Mandatory inputs | Output and key guardrails | Exit/acceptance gate |
|:--|:--|:--|:--|:--|
| **P0 — foundation** | `create_experiment_case()` / `validate_experiment_case()` | Fuel identity + phase; initial geometry; absolute P; gas composition; T; flow; effective acceleration; boundary conditions; provenance | Immutable typed case with SI-normalized fields, units, missing-data flags, uncertainties and experimental configuration | Round-trip schemas, strict unit tests and provenance tests; rejects inconsistent quantities |
| **P0** | `get_property_data()` | Chemical species, phase, temperature, pressure, property name, source | Versioned fuel/oxidizer properties (e.g. density, viscosity, Cp, conductivity, diffusivity, latent heat); source DOI/URL and valid range | No unreferenced coefficients, no extrapolation without explicit flag; interpolation covered by reference tables |
| **P0** | `assess_model_applicability()` | Validated case + requested prediction target | Supported regime, missing physics, domain limits, disclaimers, recommended model; **no** predicted flame result | Out-of-domain cases fail closed; test contradictory flow/gravity/fuel cases |
| **P1 — transport** | `calculate_transport_numbers()` | Characteristic length, velocity, gravity, density, viscosity, diffusivities, expansion data | Reynolds, Péclet, Grashof/Richardson (where defined), Lewis, Schmidt and meaningful interpretation only within assumptions | Reproduce hand-checked dimensionless values; handle zero-flow mathematical limits correctly |
| **P1** | `estimate_species_diffusion()` | Gas conditions, species diffusivity source, geometry, boundary concentrations, time or quasi-steady assumptions | O2/fuel transport estimate with boundary and validity tags, not direct fire risk | Species mass conservation, positivity, analytical diffusion reference cases |
| **P1** | `estimate_heat_transfer()` | Geometry, material/transport properties, initial/boundary T, radiative conditions | Conductive/convective/radiative heat flux components, energy balance and error estimates | Energy closure tests and reference benchmarks; warn if radiation omitted |
| **P2 — selected droplet track** | `simulate_droplet_history()` | Fuel property records, measured/validated coefficients, initial diameter/T, composition/P/T, flow | Time series `d²(t)`, temperature, estimated evaporation rate, model uncertainty; optionally a **calibrated** K(t) | Reproduce d² baseline when its assumptions are enforced; fit/validate with disjoint datasets |
| **P2** | `assess_droplet_extinction()` | Time-dependent droplet and gas states, selected validated radiation/kinetics model, measured limits | *Model-dependent* hot-flame extinction indicator and remaining droplet mass, with applicability range; cool-flame state tracked separately | Compare predictions with withheld FLEX data; report confusion/error and calibration, not a single universal threshold |
| **P3 — richer chemistry** | `evaluate_reaction_mechanism()` | Fuel/oxidizer species, temperature, pressure, trusted reaction mechanism with provenance | Rates and validity warnings from a published mechanism; never infer species from fuel name alone | Element/species conservation and validated kinetic reference cases |
| **P3** | `simulate_reacting_flow()` | Selected geometry and mesh, chemistry, radiation, boundary/initial conditions, solver tolerances | Resolved concentration/T/flow fields and uncertainty/error metadata; configurable reduction from 3D → radial/2D only when justified | Grid/time-step convergence, conservation, solver stability, independent benchmarks |
| **P4 — alternate solid-fuel track** | `simulate_solid_fuel_heating()` and `assess_flame_spread()` | Material-specific pyrolysis, geometry, thermal properties, flow, oxidizer composition and external heating | Material heating and validated **experiment-specific** flame spread/extinction estimates | Independent SoFIE-style material/flow/pressure test cases; no reuse of liquid-droplet K |
| **P5 — evidence** | `import_experimental_series()`, `compare_to_experiment()`, `estimate_uncertainty()` | Raw datasets, units, sensor uncertainties, experiment IDs, model predictions | Provenance-checked traces, residuals, RMSE/MAE with physical units, coverage, uncertainty intervals, out-of-domain flags | Reproducible results, held-out experiment validation, error budgets and independently reviewed acceptance bands |
| **P6 — orchestration** | `tool_registry()`, `explain_applicability()`, `cite_model_evidence()` | Typed requests; selected model, provenance and tool versions | Tool JSON schema, dependency-aware graph, actionable missing data, citations and traceable explanations | Agent integration tests: no fabricated K, no invented experimental data, no wrong-physics claims |

### Why this order?

- Accurate property and configuration data is prerequisite for transport calculations; classification based on a scalar `g` alone cannot determine if **forced ventilation** dominates buoyancy.
- For a liquid droplet, diffusion, evaporation, energy loss, imposed flow, and chemistry have **coupled** effects. A correlation for K must be fuel- and condition-specific, with measured uncertainty and provenance.
- Solid-fuel flame spread is a separate geometry/material/pyrolysis problem, not a generalized droplet lifetime formula.
- High-dimensional reacting-flow solvers should be introduced **after** reliable reduced-order baselines and experimental calibration, not before.

## Recommended deliverables in the next two iterations

### Iteration A — reproducible scientific case layer

1. Typed case definitions (`Atmosphere`, `Fuel`, `Geometry`, `Flow`, `GravityEnvironment`, `Measurement`) with explicit *absolute pressure*, composition basis, units, uncertainty, time basis, and data provenance.
2. Properties catalog using references or local measured records; no anonymous empirical constants; explicit interpolation and out-of-range behavior.
3. Model applicability and required-input report for **droplet versus solid**, microgravity versus partial gravity, imposed flow versus quiescent.
4. Deterministic JSON tool schemas and examples for agent orchestration. Record code version and model assumptions in every result.

**Accept only when** serialization, SI conversions, contradictory conditions, missing values and unsupported-fuel behavior are tested; no flame prediction is emitted for unsupported cases.

### Iteration B — first quantitatively testable droplet model

1. Transient single-droplet evaporation/heating with explicit fuel-property tables and chosen ambient mixture, pressure and temperature.
2. Diffusion and heat-transfer submodels, each individually verified against analytical or documented numerical reference cases.
3. A numerical integrator that reports solver convergence and conservation residuals.
4. Experimental import pipeline, uncertainty-aware calibration, train/validation split by **experimental run**, and an experiment comparison report.

**Accept only when** model predictions have documented errors relative to independent experimental observations over a clearly specified domain. Do not promise a fixed percentage error; tolerance bands depend on quantities, measurement errors and application.

## Proposed result contract for every *new* physics tool

```json
{
  "status": "success | error | unsupported",
  "model_id": "named-and-versioned-model",
  "fidelity": "identity | correlation | reduced_order | reacting_flow",
  "outputs": {},
  "units": {},
  "applicability": {"domain": {}, "inside_validated_domain": false},
  "assumptions": [],
  "limitations": [],
  "warnings": [],
  "missing_inputs": [],
  "uncertainty": {"method": "not_estimated", "values": null},
  "provenance": {"source_ids": [], "calibration_dataset": null, "version": null}
}
```

The JSON above is a **proposed future schema**, not already implemented in v0.2.0. This package's current `ScientificResult` is intentionally smaller and keeps `status: success | error` for backward compatibility.

## Experimental evidence and references to seek

- **NASA FLEX / droplet combustion:** Obtain digitized experimental observations (droplet diameter versus time, pressure, oxygen/diluent composition, flame luminosity/extinction observations, K uncertainties and measured flow). NASA documents that visible flame extinction does not exclude subsequent cool-flame chemistry. *Do not fabricate unavailable time series or constants.*
- **NASA SoFIE-MIST / SoFIE-GEL:** For solids, independently validate effects of external heat flux, airflow, O2, total pressure, fuel geometry and pyrolysis.
- **NASA microgravity environment records:** distinguish quasi-steady residual accelerations, transient g-jitter and imposed gas flow; never label the ISS gravitational field magnitude as experimental effective gravity.
- **Authoritative physical properties and mechanisms:** retain source/units/valid ranges and avoid treating transport coefficients as universal across P, T or gas mixture.

References:

- https://www.nasa.gov/centers-and-facilities/glenn/what-is-microgravity/
- https://www.nasa.gov/missions/station/studying-combustion-and-fire-safety/
- https://science.nasa.gov/biological-physical/investigations/sofie-mist/
- https://science.nasa.gov/biological-physical/investigations/sofie-gel/
- https://science.nasa.gov/biological-physical/investigations/sofie/

## Testing and numerical quality gates

- **Unit / property tests:** check extreme and ordinary cases, unit round-trip, dimensional consistency, conservation and deterministic reproducibility; test nonfinite/incorrectly typed inputs.
- **Physics benchmark tests:** compare each individual submodel to known analytical limits, independent implementations or measured reference cases.
- **Experimental validation:** split by experiment (not individual points from the same run); report signed error, MAE/RMSE, confidence/uncertainty intervals, worst-case regimes, and measured variables with units.
- **Sensitivity and uncertainty:** vary relevant property uncertainties and initial conditions; verify model response is plausible without pretending all uncertain parameters are known.
- **Model applicability audits:** explicitly report when K is unavailable, a correlation has no support for the supplied fuel/P/T/flow/gravity, or experimental conditions lie outside validated range.
- **Governance:** pin property source versions; log model/config hashes and solver settings; document any changes that alter predictions.

## Important modeling boundaries

Do not interpret equal bulk oxygen partial pressure as equal burning behavior; distinguish oxygen **fraction** from oxygen **partial pressure**, gas **partial pressure** from local species **transport**, and experiment **microgravity** from a gravitational field expressed in g. Do not infer a measurable flame boundary from a d²-law mathematical endpoint. Avoid claiming safety certification or quantitative fire prediction without external validation.
