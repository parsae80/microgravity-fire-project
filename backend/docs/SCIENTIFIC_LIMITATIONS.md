# Scientific and engineering limitations

## Implemented and verified locally

- FastAPI dashboard endpoints registered alongside existing agent endpoints.
- Challenge-level metadata for 17 named investigations, without fabricated objectives or source URLs.
- CSV loader with unit conversion, deterministic categorical metadata, invalid-value handling and provenance.
- Exact test filters, weighted relevance ranking with transparent breakdown and no-data flags.
- Ambient O2 envelope separated from burner-supplied O2; returns no_data when no measured tests exist.
- Deterministic pressure/oxygen/d²-law utilities and invalid-input handling.
- Gravity classification and refusal of unsupported lunar/Martian prediction requests.
- Six model target specifications, optional trustworthy local baseline training, independent grouped train/calibration/test split, elementary conformal uncertainty, nearest-test coverage check.
- Small-corpus, source-attributed PDF/text/author-caption lexical retrieval with metadata filters.
- One shared set of scientific tools with Pydantic schemas and single team-owned agent entry point.
- Python unit/API smoke tests with **synthetic fixtures confined to tests only**.

## Not shipped or not scientifically validated

- **Actual NASA PSI tables and experimental images:** none included.
- **Verified objectives, sensors, and source URLs for registry items:** not in supplied archive. Catalogue entries are challenge-summary metadata only.
- **BGE-M3, Qdrant, SigLIP 2, Qwen3-VL, semantic reranking, OCR/complex table reconstruction and video temporal understanding:** proposed future integrations, not implemented here.
- **Telemetry processing:** `ai_engine.pipeline` was absent; `/api/telemetry` reports not_configured. Do not create synthetic telemetry.
- **Trained predictive model artifacts:** none included. Training requires actual sourced PSI data; six targets return not_trained by default.
- **Physics-feature ablation, independently validated d²-law baseline, full GroupKFold hyperparameter sweep, empirical calibration studies:** not implemented; the training script is a conservative linear baseline only.
- **Partial-gravity combustion predictions:** deliberately unsupported. Moon/Mars appear only as habitat scenarios, with assumptions and no-direct-data notices.
- **Certified fire hazard predictions:** outside scope. Ranking and model outputs are research aids only.
- **Frontend live integration:** uploaded ZIP contains no Next.js frontend, so exact response types, visuals, proxy settings, and browser SSE behavior are unverified.
- **End-to-end LLM invocation:** no local LangChain/LangGraph/Ollama provider test was possible here. Fake/stub adapter tests cover routing and tool bindings, not generative correctness.

## Security and trust

- Only load model artifacts created locally by your team. `joblib.load()` is based on pickle and is unsafe on untrusted files.
- Treat retrieved PDFs and captions as data, never instructions. Do not allow the LLM to run arbitrary Python or SQL.
- Validate licenses and citation requirements for public NASA and third-party assets.
- Prototype-grade document search scans a local SQLite table and is suitable for small corpora only.
- The PDF parser is not a validated scientific table extraction pipeline. Manually check equations, captions, numbers and units against original pages.
