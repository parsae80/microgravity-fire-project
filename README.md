# Flame in Freefall: AI-Powered Fire Safety Insights

Production-ready scaffold for a NASA Space Apps concept that analyzes synthetic microgravity combustion telemetry with a Streamlit dashboard, FastAPI backend, and modular AI analysis pipeline.

## Structure

- `web_app/`: Streamlit UI, visualization components, human validation controls, FastAPI API.
- `ai_engine/`: Event detection, risk classification, LLM summary generation, and analysis orchestration.
- `data/mock_telemetry.csv`: Synthetic telemetry for ignition/extinction behavior.

## Quickstart

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
streamlit run web_app/app.py
```

API server:

```bash
uvicorn web_app.api:app --reload
```

## Caution: Revisions Required When the Real Dataset Arrives

The current pipeline is built and tested on **synthetic data** from
`scripts/generate_mock_data.py`. Many values, thresholds and assumptions are tuned
to that mock data and **must be reviewed** before trusting results on real NASA
SoFIE / Saffire telemetry.

### Recommended first step
Add a single adapter, `ai_engine/modules/data_loader.py`, that converts the real
dataset into the standard schema below. If every other file only consumes this schema,
most of the revisions listed afterwards become threshold tuning rather than rewrites.

Standard schema: `timestamp` (s), `chamber_temp_c`, `oxygen_pct`, `pressure_kPa`,
`light_intensity_lux`, `sample_id`, `material_name`.

### Files to revise

| File | What to check |
|------|---------------|
| `config.py` | Ambient temperature, O2 and pressure baselines; ignition gradient threshold (Δ); extinction light threshold and hold time; risk thresholds; file paths. All are currently calibrated to mock data. |
| `ai_engine/modules/event_detector.py` | Sample rate (assumes 10 Hz); light-based extinction (assumes a light sensor exists; real data may use a radiometer, camera brightness or none at all); rolling window sizes vs. real sensor noise; recordings longer/shorter than 100 s; missing values and gaps. |
| `ai_engine/modules/risk_classifier.py` | LOW / MODERATE / HIGH thresholds for peak temp, heat rate and burn duration. Recalibrate against real burns and, if possible, known NASA material flammability ratings. |
| `ai_engine/modules/llm_agent.py` | Prompt text (units, sensor names, experiment description); mock fallback summary, which describes synthetic behavior. |
| `ai_engine/pipeline.py` | `material_metadata` structure (real data may include atmosphere, flow speed, sample thickness, test ID); handling of samples that never ignite. |
| `web_app/app.py` | File loader (real formats may not be CSV); sample/material selector; any hard-coded column names. |
| `web_app/components/charts.py` | Column names, axis labels and units; time-axis range; performance with larger datasets. |
| `web_app/components/human_validation.py` | Slider ranges (currently 0–100 s); slider step size (currently 0.1 s, matching 10 Hz). |
| `web_app/components/leaderboard.py` | Material list (currently the 5 mock materials); score columns if the classifier changes. |
| `web_app/api.py` | Pydantic request/response schemas; upload size limits. |
| `tests/test_event_detector.py` | Expected values (ignition ≈ 25 s, extinction ≈ 65 s) are **mock-data facts**. Keep these tests on mock data, and add separate tests using a small, hand-verified excerpt of real data. |
| `scripts/generate_mock_data.py` | Keep it for testing, but update it to match the real schema, sample rate and signal ranges. |
| `.github/workflows/tests.yml` | Do not download large or restricted real data in CI; keep tests on mock data plus small committed excerpts. |
| `requirements.txt` | Add readers for real formats if needed (e.g. `pyarrow`, `h5py`, `openpyxl`). |
| `.gitignore` / `data/` | Decide whether real data may be committed (size, licensing); otherwise ignore it and document where to download it. |

### Validation checklist
- [ ] Detected ignition/extinction times agree with NASA's published event times or video for at least a few tests.
- [ ] Non-igniting tests are not flagged as ignition.
- [ ] Risk ranking of materials is physically plausible and consistent with known flammability data.
- [ ] Dashboard loads the largest real file without freezing.
- [ ] All results shown in the dashboard are labeled as **real** or **synthetic**.
