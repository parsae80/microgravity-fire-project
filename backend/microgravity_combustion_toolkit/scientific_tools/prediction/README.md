# Future prediction package (intentionally without executable predictors)

This package is reserved for validated models **after** NASA PSI data import,
source-linked property acquisition, model applicability specification,
independent run-level validation, and uncertainty calibration.

The intended modules are `contracts.py`, `registry.py`, `droplet_history.py`,
`validation.py`, and `inference.py`. Different target observables (droplet
history, solid-fuel spread, smoke transport, and flame extinction) require
separate model families and separate validation evidence.

See `PREDICTION_ARCHITECTURE.md` in the repository root. The existing
`scientific_tools.droplet` is a mathematical d²-law baseline only.
