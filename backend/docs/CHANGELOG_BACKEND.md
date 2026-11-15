# Backend-only revision log — 2026-11-14

## Current change: route-test compatibility

- `backend/main.py`: include dashboard routes only when `app.router` is a real
  `fastapi.APIRouter`. Some isolated agent tests use a fake FastAPI whose
  `include_router` records an `_IncludedRouter` sentinel without `.path`; that
  fake implementation is not a real route and should not be included in route
  introspection. In genuine FastAPI the registration is unchanged.
- `backend/tests/test_app_compat.py`: checks both real dashboard/API routing and
  a simulated test-double environment (in a separate Python process).
- `backend/README_BACKEND.md`: installation procedure, ownership boundary,
  commands and scientific limitations.
- **No edits** to `ai_engine` or `backend/agent` are bundled.

## Retained from prior backend revision

- Curated CSV test loader with provenance, explicit oxygen-source distinctions.
- Habitat ranking, physics utilities, comparison and envelope endpoints.
- Model specifications, guarded training/prediction and model-card endpoint.
- Source-attributed lexical report and original-caption retrieval baseline.
- No NASA PSI measurements, trained artifacts, model providers or frontend are
  shipped in this patch.

## Compatibility limits

The reported external test `tests/test_ai_engine.py` was not in the supplied
archive. The fix was validated against a representative `_IncludedRouter` fake,
not against the exact unavailable test implementation. The teammate's agent
may have diverged from the previous archive, so run the full team suite too.
