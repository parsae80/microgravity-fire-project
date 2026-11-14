# Scientific agent

## What is set up

This is a single scientific research agent, not a collection of collaborating agents. It takes a question, routes it to relevant tools, gathers evidence, checks the draft for unsupported claims, and returns a typed response.

| Technology | Role in this project | Current status |
|---|---|---|
| **LangChain v1** | Creates the tool-calling agent with `create_agent`. | Connected to the orchestration flow. |
| **LangGraph** | Runs the route → agent workflow and keeps development checkpoints in memory. | Connected; checkpoints are lost when the process restarts. |
| **LiteLLM + `langchain-litellm`** | Provides one model interface for local and cloud providers. | Connected; LiteLLM is constrained below 1.106 because the 1.106.x tool-call path imports optional MCP proxy modules. |
| **Ollama + Qwen 3.5 4B** | Default local model; the provider checks that Ollama, the model, and tool-call capability are available. | Configured by default; model execution needs Ollama running locally. |
| **LlamaIndex Core** | Supplies the retrieval adapter interface for documents and metadata filters. | Adapter is implemented, but no real index or ingestion pipeline is connected. |
| **Pydantic** | Defines and validates requests, responses, evidence, and verification results. | Connected to the agent and FastAPI API. |
| **FastAPI** | Exposes `POST /api/agent` for a structured response and `POST /api/agent/stream` for streamed events. | Connected. The frontend chat and investigation briefs call `POST /api/agent`. |

The tool registry defines `search_documents`, `search_investigations`, `query_experimental_data`, `compare_experiments`, `run_scientific_analysis`, and `verify_evidence`. Document search currently uses one explicitly labeled mock passage. Investigation, measurement, comparison, and analysis services return “unavailable” until real services are connected. The verification checks are basic grounding checks, not proof of scientific correctness.

The orchestration package lives in `ai_engine/`. Tool interfaces are registered in `ai_engine/agents/tool_registry.py`; each tool validates arguments and returns structured dictionaries. Register a tool there and add its name to the relevant route group in `ai_engine/agents/router.py`.

Document retrieval is isolated behind `ScientificRetriever` in `ai_engine/rag/interface.py`. `MockScientificRetriever` is a wiring example explicitly marked as mock. To connect a LlamaIndex index, pass its index or retriever into `AgentOrchestrator(retriever=...)`; metadata filters are applied when the supplied index/retriever supports them. No ingestion pipeline is included.

## Local Ollama setup

From the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cp .env.example .env
ollama pull qwen3.5:4b
ollama serve
python -m ai_engine.cli "What sources are available about microgravity combustion?"
```

The application reads `.env` automatically when present, and environment variables override file values. Before constructing the tool-calling agent, the provider checks Ollama connectivity, model installation, and the model's advertised `tools` capability. Model and endpoint are configurable with `LLM_MODEL` and `OLLAMA_BASE_URL`.

Run the FastAPI application with `uvicorn backend.main:app --reload --port 8000` after installing backend dependencies. The API exposes `GET /api/health`, `POST /api/agent` for a complete structured response, and `POST /api/agent/stream` for server-sent progress events. The same application also registers the dashboard data routes listed in [README.md](README.md); they currently return empty or `no_data` results because no curated PSI test data is loaded. The `backend.agent.agent` adapter also exposes `invoke_agent`, `ainvoke_agent`, and `stream_agent` for Python callers. The frontend calls `POST /api/agent` (`frontend/src/lib/api.ts`), and its TypeScript types in `frontend/src/lib/types.ts` mirror `ai_engine/schemas/agent.py`; update both when the schema changes. Because `AgentRequest` has no habitat or sandbox fields, the chat sends the selected habitat and, when the user opts in, the sandbox conditions as a `Context:` block appended to `question` (capped at the 4000-character limit). The frontend does not use the streaming endpoint yet.

## Providers

The orchestration layer depends on LiteLLM and the maintained `langchain-litellm` `ChatLiteLLM` adapter. Set `LLM_PROVIDER` to `ollama`, `openai`, `groq`, `qwen`, or `openrouter`, set `LLM_MODEL`, and provide `LLM_API_KEY` or the provider's standard key environment variable for cloud providers. Ollama requires no cloud credential. Tool execution remains inside LangChain tools regardless of provider.

## Evidence and limits

The current registry returns explicit unavailable responses for investigation, measurement, comparison, and deterministic-analysis services that are not connected. The mock retrieval passage is not a NASA finding. Verification checks source presence and numeric tokens; it does not guarantee scientific correctness. Never present mock content as measured data.
