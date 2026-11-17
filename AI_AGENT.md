# Scientific agent

## What is set up

This is a single scientific research agent, not a collection of collaborating agents. It takes a question, routes it to relevant tools, gathers evidence, checks the draft for unsupported claims, and returns a typed response.

| Technology | Role in this project | Current status |
|---|---|---|
| **LangChain v1** | Creates the tool-calling agent with `create_agent`. | Connected to the orchestration flow. |
| **LangGraph** | Runs the route → agent workflow and keeps development checkpoints in memory. | Connected; checkpoints are lost when the process restarts. |
| **LiteLLM + `langchain-litellm`** | Provides one model interface for local and cloud providers. | Connected; LiteLLM is constrained below 1.106 because the 1.106.x tool-call path imports optional MCP proxy modules. |
| **Ollama + Qwen 3.5 4B** | Default local model; the provider checks that Ollama, the model, and tool-call capability are available. | Configured by default; model execution needs Ollama running locally. |
| **LlamaIndex Core** | Supplies an optional retrieval adapter interface for documents and metadata filters. | Adapter is available; the running API uses the local lexical index described below instead. |
| **Pydantic** | Defines and validates requests, responses, evidence, and verification results. | Connected to the agent and FastAPI API. |
| **FastAPI** | Exposes `POST /api/agent` for a structured response and `POST /api/agent/stream` for streamed events. | Connected. The frontend chat and investigation briefs call `POST /api/agent`. |

The tool registry defines `search_documents`, `search_investigations`, `query_experimental_data`, `compare_experiments`, `run_scientific_analysis`, and `verify_evidence`. The API's orchestrator (`backend/agent/agent.py`) connects them to real sources:

- **Document search:** `LocalCorpusRetriever` (`backend/rag/retriever.py`) over `data/research/` and `data/nasa_psi/documents/`, using the SQLite lexical index in `artifacts/research.sqlite`. The index rebuilds automatically when a corpus file is added, changed or removed; `python -m backend.rag.index` rebuilds it manually.
- **Investigation, measurement, comparison and analysis tools:** the cleaned NASA PSI tests in `data/nasa_psi/experiments/cleaned/` (`backend/agent/data_services.py`).
- **Calculation tools:** unit conversions, atmosphere comparison, gravity labels, input checks and d²-law formulas from `backend/microgravity_combustion_toolkit/` (`backend/agent/toolkit_tools.py`).

The verification checks are basic grounding checks, not proof of scientific correctness.

The orchestration package lives in `ai_engine/`. Tool interfaces are registered in `ai_engine/agents/tool_registry.py`; each tool validates arguments and returns structured dictionaries. Register a tool there and add its name to the relevant route group in `ai_engine/agents/router.py`.

Document retrieval is isolated behind `ScientificRetriever` in `ai_engine/rag/interface.py`. A bare `AgentOrchestrator()` falls back to `MockScientificRetriever`, a wiring example explicitly marked as mock, and its data services return “unavailable”. To use another index, pass a retriever or LlamaIndex index into `AgentOrchestrator(retriever=...)`; metadata filters are applied when it supports them. How to add documents is described in [backend/docs/RAG_INGESTION.md](backend/docs/RAG_INGESTION.md).

## Local Ollama setup

From the repository root:

```bash
./setup.sh                 # installs dependencies and creates .env from .env.example
ollama pull qwen3.5:4b
ollama serve               # if the Ollama app is not already running
./dev.sh                   # API on :8000, frontend on :3000
```

Ask a question in the frontend chat, or call the API directly:

```bash
curl -s http://localhost:8000/api/agent -H 'Content-Type: application/json' \
  -d '{"question": "Which PSI investigations studied droplet extinction?"}'
```

`python -m ai_engine.cli "..."` also works, but it uses a bare orchestrator with the mock retriever and no data services, so it is only useful for checking the provider connection.

The application reads `.env` automatically when present, and environment variables override file values. Before constructing the tool-calling agent, the provider checks Ollama connectivity, model installation, and the model's advertised `tools` capability. Model and endpoint are configurable with `LLM_MODEL` and `OLLAMA_BASE_URL`.

To run the API alone, use `./dev.sh backend` or `uvicorn backend.main:app --reload --port 8000`. The API exposes `GET /api/health`, `POST /api/agent` for a complete structured response, and `POST /api/agent/stream` for server-sent progress events. The same application also registers the dashboard data routes listed in [README.md](README.md), backed by the cleaned PSI tables. The `backend.agent.agent` adapter also exposes `invoke_agent`, `ainvoke_agent`, and `stream_agent` for Python callers. The frontend calls `POST /api/agent` (`frontend/src/lib/api.ts`), and its TypeScript types in `frontend/src/lib/types.ts` mirror `ai_engine/schemas/agent.py`; update both when the schema changes. Because `AgentRequest` has no habitat or sandbox fields, the chat sends the selected habitat and, when the user opts in, the sandbox conditions as a `Context:` block appended to `question` (capped at the 4000-character limit). The frontend does not use the streaming endpoint yet.

## Providers

The orchestration layer depends on LiteLLM and the maintained `langchain-litellm` `ChatLiteLLM` adapter. Set `LLM_PROVIDER` to `ollama`, `openai`, `groq`, `qwen`, or `openrouter`, set `LLM_MODEL`, and provide `LLM_API_KEY` or the provider's standard key environment variable for cloud providers. Ollama requires no cloud credential. Tool execution remains inside LangChain tools regardless of provider.

In Docker or on Cloud Run, `.env` is not copied into the image. `docker compose` passes it to the backend container and points `OLLAMA_BASE_URL` at the host; for a deployed service, set the `LLM_*` variables on the service itself.

## Evidence and limits

Tools return explicit unavailable responses when a service is not connected (for example in the bare CLI orchestrator). The mock retrieval passage is not a NASA finding. Verification checks source presence and numeric tokens; it does not guarantee scientific correctness. Never present mock content as measured data.
