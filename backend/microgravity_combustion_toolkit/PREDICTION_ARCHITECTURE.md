# Prediction architecture — v0.4.1

The project has separate layers:

1. **Case and source records:** strict experimental quantities and provenance (`cases.py`, `provenance.py`).
2. **Math and transport diagnostics:** classical d² arithmetic plus independent Gr/Re/Ri calculations (`prediction/dimensionless.py`). Neither predicts extinction.
3. **Evidence assessment:** cool-flame observation matching and coefficient-transfer eligibility (`prediction/cool_flame.py`, `prediction/coefficient_transfer.py`). No data are inferred when missing.
4. **Reviewable dataset integration:** normalized JSON `EvidenceBundle` loaded server-side (`prediction/datasets.py`). Real NASA experimental datasets must be mapped, cited and reviewed before they are used; no raw datasets were supplied with this version.
5. **Applicability and orchestration:** model gate (`prediction/applicability.py`) for the existing constant-K case, per-tool checks for independent diagnostics, and the allowlisted `orchestrator_bridge.py`.

The constant-K gate defaults to exactly zero steady sample-relative flow; the caller can explicitly opt into a project-defined 0 < U <= 0.01 m/s with a warning, but only if the coefficient reference speed and direction match. This is not a validated flame-regime threshold. The legacy `scientific_tools.applicability` function now delegates to the canonical gate and remains deprecated. Transport “screening” computes dimensionless numbers, not a go/no-go safety decision.

The full-case gate returns `defer_to_tool` for an implemented nonpredictive diagnostic or evidence matcher. A tool must still validate its own input and evidence; the gate never grants blanket approval. Unsupported predictors remain `blocked`. No model is labeled empirically validated in the registry.

The path to future predictive results is: import measured histories and phase annotations → curate/run-index them → fit or identify a model with published assumptions → benchmark against independent held-out runs → audit uncertainty and limits → register an explicit validated model version and update the gate. A source ID or passing software test is not model validation.

**Do not use for safety-critical decisions.**
