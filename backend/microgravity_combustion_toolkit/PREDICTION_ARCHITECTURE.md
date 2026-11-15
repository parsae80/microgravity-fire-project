# Prediction architecture — v0.4.0

The project has separate layers:

1. **Case and source records:** strict experimental quantities and provenance (`cases.py`, `provenance.py`).
2. **Math and transport diagnostics:** classical d² arithmetic plus independent Gr/Re/Ri calculations (`prediction/dimensionless.py`). Neither predicts extinction.
3. **Evidence assessment:** cool-flame observation matching and coefficient-transfer eligibility (`prediction/cool_flame.py`, `prediction/coefficient_transfer.py`). No data are inferred when missing.
4. **Reviewable dataset integration:** normalized JSON `EvidenceBundle` loaded server-side (`prediction/datasets.py`). Real NASA experimental datasets must be mapped, cited and reviewed before they are used; no raw datasets were supplied with this version.
5. **Applicability and orchestration:** model gate (`prediction/applicability.py`) for the existing constant-K case, per-tool checks for independent diagnostics, and the allowlisted `orchestrator_bridge.py`.

The full-case gate returns `defer_to_tool` for an implemented nonpredictive diagnostic or evidence matcher. A tool must still validate its own input and evidence; the gate never grants blanket approval. Unsupported predictors remain `blocked`. No model is labeled empirically validated in the registry.

The path to future predictive results is: import measured histories and phase annotations → curate/run-index them → fit or identify a model with published assumptions → benchmark against independent held-out runs → audit uncertainty and limits → register an explicit validated model version and update the gate. A source ID or passing software test is not model validation.

**Do not use for safety-critical decisions.**
