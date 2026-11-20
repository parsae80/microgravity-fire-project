# REST API Contract

Run: `./dev.sh backend` or `uvicorn backend.main:app --port 8000` from the project root. Prefix: `/api`. Interactive docs: `/docs`.

## Dashboard endpoints

| Method | Path | Input | Output |
| --- | --- | --- | --- |
| GET | `/api/health` | none | `status`, `agent`, `dashboard_data`, `n_tests_loaded` |
| GET | `/api/habitats` | none | List of scenario habitats, `x_o2` fractions, pressure kPa, gravity g, assumption flag |
| GET | `/api/investigations` | optional `habitat` | Challenge-level registry list, `n_tests`, `data_status`; NOT measured results |
| GET | `/api/investigations/{id}` | investigation ID | Registry metadata + up to 100 tests |
| GET | `/api/tests` | `investigation_id`, `family`, `fuel_name`, `oxygen_location`, `min_o2`, `max_o2`, `min_pressure_kpa`, `max_pressure_kpa`, `limit`, `offset` | Exact-filtered PSI test records; empty list if no data |
| GET | `/api/rank` | `habitat`, comma-separated `functions` | Research-relevance rows: `score`, `grade`, `breakdown` (applicability, credibility, decision), `parts`, `reasons`, `gaps`, flags, evidence level |
| POST | `/api/predict` | `{ "family":"droplet", "habitat":"iss", "inputs":{"x_o2":0.21,"pressure_kpa":101.325} }` | Model status/physics/gravity context; no predictions until trained |
| GET | `/api/envelope` | optional `habitat` | Ambient and burner points strictly separated; no recommendations without validated method |
| GET | `/api/compare` | `test_a=FLEX/id1&test_b=FLEX/id2` | Controlled/confounded/replicate/invalid result and raw rows |
| GET | `/api/model-card` | none | Six target model specs with `trained`/`not_trained` status |
| GET | `/api/provenance` | none | Source files and cleaning/audit actions |
| GET | `/api/datasets` | none | Cleaned PSI CSV tables available to the Data Lab |
| GET | `/api/datasets/{file_name}` | file name from `/api/datasets` | Raw CSV text of that table; 404 for any other name |
| GET | `/api/safety-evidence` | none | Suppression, prevention (including 0 g vs 1 g bounds), detection and coverage summaries from loaded tests; `no_data` if none |
| GET | `/api/telemetry` | none | Availability status; optional processing dependency is absent |
| GET | `/api/figures?q=...` | query and optional `limit` | Sourced figure-caption lexical search |
| GET | `/api/figures/{id}` | figure ID | Original caption and metadata |
| GET | `/api/figures/{id}/asset` | figure ID | Local source image only if manifest-listed and supported format |

### Relevance score and unit semantics

`score = (applicability × credibility × decision)^(1/3)`. Applicability compares the habitat's O₂/pressure envelope, airflow (ventilation and buoyant flow [α·g·(T_f−T∞)/T∞]^(1/3) in partial gravity) and material with the tests; credibility counts distinct test conditions, record detail and whether a validated model covers the habitat; decision value rewards burn/extinguish outcomes near the habitat and the selected objective. Grades: strong ≥ 0.7, partial ≥ 0.5, otherwise indirect. Scores are **research relevance**, not quantitative flammability or crew safety.

All `x_o2` fields mean **mole fraction**, not percent. Pressure values are **kPa** internally. Oxygen source is explicitly `ambient` or `burner_supplied`. `p_o2_kpa` is computed only from explicitly supplied compatible inputs.

### Responses with no data

- `GET /api/tests` → `[]`
- `GET /api/envelope` → `{ "status":"no_data", "points":[], "burner_points":[], ... }`
- `GET /api/model-card` → six `not_trained` targets
- `POST /api/predict` → models marked `not_trained`, `missing_inputs`, `out_of_scope`, or `invalid_input`; unsupported lunar/Martian regimes are never interpolated.

### Example query

```bash
curl -G http://127.0.0.1:8000/api/rank \
  --data-urlencode 'habitat=iss' \
  --data-urlencode 'functions=prevention,suppression'
```

## Agent endpoints

`POST /api/agent` accepts canonical:

```json
{"question":"List sourced methanol droplet experiments", "metadata_filters":{"fuel_name":"methanol"}, "history":[]}
```

Legacy input also accepted:

```json
{"task":"Compare the Moon scenario and ISS atmosphere", "habitat":"moon_base", "style":"chat"}
```

Response contains `conversation_id`, `answer`, `intent`, `evidence`, `verification`, `tool_events`, `errors`, `metadata`.

`POST /api/agent/stream` uses `text/event-stream`: currently yields a `route` event followed by a `final` event. **Per-token streaming is not implemented in this revision**; this avoids unstable tool-trace event handling. The frontend adapter must treat `final.response` as the authoritative result.

### Frontend integration boundary

The uploaded ZIP did not include your Next.js `src/lib/api.ts`, `types.ts` or dashboard components. The listed backend routes work locally, but the exact frontend response mapping and deployed proxy were not verified. Compare frontend requests against `/openapi.json` before claiming full UI compatibility.
