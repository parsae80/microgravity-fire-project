# NASA Space Apps 2026 — Flame in Freefall: objective gap analysis

Reviewed on **2026-11-14**. The official challenge page was searchable, but its detailed resource page returned an access error from the browsing tool. The exact detailed objectives and ten resources were available in an independent reproduction by the HackAthlone local NASA Space Apps event. Treat the official challenge page as authoritative if the wording differs.

- Official: https://www.spaceappschallenge.org/2026/challenges/flame-in-freefall/?tab=resources
- Detailed accessible reproduction: https://hackathlone.com/challenges/flame-in-freefall
- NASA PSI search: https://psi.nasa.gov/physci/repo/search?q=combustion
- NASA combustion programs: https://www.nasa.gov/glenn/glenn-expertise-space-exploration/physical-sciences-program/combustion-science/
- Rules: https://www.spaceappschallenge.org/legal/

## Exact challenge emphasis

The challenge calls for an **SI-powered web-based interactive dashboard** that **summarizes, ranks, and interprets** NASA microgravity combustion investigations for human spacecraft fire safety. Suggested uses include (1) identifying studies relevant to spacecraft, stations, lunar/Martian bases and pressurized rovers, (2) extracting information that supports later prediction of flammability and fire scenarios, and (3) identifying research informing prevention, detection and suppression technology. The target audience may include scientists, researchers, students and aerospace engineers. Experimental objective, fuel, sample dimensions, flow and oxygen conditions, varied test parameters, sensors, and between-investigation similarities/differences are suggested views.

The brief explicitly excludes rocket-engine/propellant fire safety from the PSI-data-driven scope. The brief states no partial-gravity combustion datasets in PSI at time of its drafting; do **not** claim microgravity experiments establish lunar/Mars flammability. Review current PSI holdings rather than making a timeless absence claim.

## Coverage matrix

| Challenge expectation | After v0.3.0 | Required for a challenge submission |
|---|---|---|
| Scientifically typed test conditions with original unit/context | **Implemented** | Connect real investigation records to case schema |
| Source traces and missing/unknown distinction | **Implemented** | Source URL, DOI, license, run-level attribution and actual downloaded observations |
| Identify relevant NASA investigations | **Not implemented** | Searchable investigation catalog and classification by prevention/detection/suppression and habitat relevance |
| Summarize experimental objectives, apparatus, samples, sensors | **Schema partly supports** | Populate from PSI and display an investigation detail page with primary-source citations |
| Compare conditions/runs and cross-investigation methods | **Not implemented** | Side-by-side comparisons, unit normalization, filters and charts with missingness badges |
| Rank investigations | **Not implemented** | Explainable **relevance** scoring with user-selected objective, matched criteria and evidence links; never rank material safety or predicted fire risk without validated models |
| Interpret results with SI/AI | **Not implemented** | Retrieval-grounded answer engine with source/run citations, uncertainty, conflict detection, and explicit “not enough evidence” cases |
| Web-based interactive dashboard | **Not implemented** | Streamlit/React frontend with search, filter, comparison, methods and evidence views |
| Extract data to support predictive modeling | **Schema supports later integration** | Real data ingest (PSI), export subsets as CSV/JSON with units, run IDs, source and license |
| Identify controls/equipment research | **Not implemented** | Index BASS/SoFIE/Saffire prevention, SAME/SAME-R smoke detection, FLEX suppression, and other relevant research; each tagged by evidence type |
| Experimentally validated physical prediction | **Not implemented and not required as an unconditional condition** | Optional later phase with scoped models, hold-out validation and uncertainty; distinguish from data-derived ranking |
| Submission readiness | **Partial** | Hosted demo or reproducible local run, project pitch/video/screenshots, license and all source acknowledgments |

## Most valuable MVP (do this BEFORE writing a higher-fidelity flame simulator)

1. **PSI catalog and 6–10 real investigation cards.** Include FLEX/FLEX-2, BASS/BASS-II, SoFIE, SAME/SAME-R, Saffire, ACME, CFI, SPICE/SLICE as data availability permits. Do not invent PSI datasets or imply all of these have downloadable cases. Index source link, objective, fuel phase, facility, relevant safety pillar, observables and dataset accessibility.
2. **Evidence ingestion:** start with verified public PSI metadata, then import a handful of *actual* experimental runs with units and source identifiers (raw+derived manifests, checksums, version/date, permissions). Mark missing fields rather than synthesizing values.
3. **Interactive dashboard:** a search/filter panel, ranked relevance list, side-by-side comparison and investigation details. Show sample geometry, O2 mole fraction, absolute pressure, gas flow, experimental gravity regime, sensors, study limitations. Plot only supplied measured observables; label synthetic illustrations distinctly.
4. **Evidence-grounded SI explanations:** question -> retrieve candidates -> direct citation and passages -> language model summary -> evidence-check -> user-facing uncertainty/unsupported notices. LLM does not generate measurements, K coefficients or material rankings.
5. **User scenario selector:** spacecraft/ISS, lunar habitat, Mars habitat, pressurized rover; prevention, detection, suppression, or fundamental model data. Rank matching *investigations* by transparent evidence coverage, e.g. match to safety pillar, material/fuel phase, available measured outcome, environment similarity and record completeness. Show the score components. No “safest atmosphere/material” conclusion.
6. **Methods/limitations page and export:** explicit distinction between real data and synthetic examples, detected vs not-measured, microgravity vs partial gravity; links to NASA documents and provenance-aware data exports.

## Suggested UI pages

- `/explore`: Investigation cards; query and filters on safety pillar, experiment family, fuel phase, facility, sensor, O2 interval, flow interval, and gravity regime.
- `/compare`: Select two studies or runs; normalized table and plot of **actual** measurements with per-variable unit and uncertainty. Different apparatus/definitions are flagged as potentially noncomparable.
- `/insights`: AI-assisted, sourced summaries from selected evidence; highlights knowledge gaps and relevance; abstains on unsupported scenarios.
- `/data`: Traceable CSV/JSON exports. For future modelers: run ID, conditions, observations, uncertainty, provenance and any missing fields.
- `/models` (future): Predictions and validation certificates **separate from** the evidence and summary pages; no fire safety verdict without independent validation.

## Acceptance demo

**Question:** “Which investigations are most relevant for fabric flammability in a ventilated crew habitat, and how do they compare with microgravity droplet experiments?”

**Expected:** BASS/SoFIE-style materials studies are prioritized for direct material flammability (if these studies are represented in the ingested evidence), with linked samples/flow/oxygen/observables and a caveat about applicability. FLEX can appear as a *different* liquid-droplet/suppression evidence family, not be ranked as a direct fabric spread predictor. An answer states which actual PSI records support every displayed assertion, and abstains where no dataset was ingested.

**Not acceptable:** ranking oxygen-only “fire hazard,” assigning moon-base failure probabilities from ISS observations, fabricated flame data or an LLM claiming safety certification.

## Hackathon timing / compliance

NASA Space Apps 2026 runs **November 14–15, 2026**; the central site states submissions close **November 15 at 11:59 PM local time**. Space Apps participation terms require open-source licensing or equivalent freedom for original submissions, and attribution/permissions for all third-party materials. Verify the final submission screen, team-location time rules and each PSI dataset’s licensing before publication.
