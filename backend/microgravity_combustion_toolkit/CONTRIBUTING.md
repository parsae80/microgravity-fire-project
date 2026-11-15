# Contributing

- Install `pip install -e '.[dev]'`, then run `python -m pytest -q`.
- Do not add experimental values without source, run ID, extraction method, measurement unit, uncertainty status and permissions/licensing.
- Do not infer `cool_flame_evidence=absent` from `visible_flame_state=absent`.
- Do not label an algorithm as flame prediction without explicit observable, independently held-out validation, in-domain scope, uncertainty and a documented limitations statement.
- Do not rank spacecraft materials by safety using only oxygen fraction, pressure or an unvalidated empirical formula.
- Update the JSON Schema and schema drift test if the case contract changes.
- Code is made available under MIT; third-party data require separately verified permissions and attribution.
