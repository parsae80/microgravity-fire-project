from __future__ import annotations

import os
from pydantic import BaseModel, Field


class LLMConfig(BaseModel):
    provider: str = "ollama"
    model: str = "qwen3.5:4b"
    ollama_base_url: str = "http://localhost:11434"
    temperature: float = Field(default=0, ge=0, le=2)
    max_retries: int = Field(default=2, ge=0, le=10)
    request_timeout: float = Field(default=60, gt=0, le=600)
    agent_max_steps: int = Field(default=10, ge=1, le=20)
    api_key: str | None = None

    @classmethod
    def from_env(cls) -> "LLMConfig":
        try:
            from dotenv import load_dotenv
            from pathlib import Path
            load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)
        except ImportError:
            pass
        return cls(
            provider=os.getenv("LLM_PROVIDER", "ollama").lower(),
            model=os.getenv("LLM_MODEL", "qwen3.5:4b"),
            ollama_base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/"),
            temperature=float(os.getenv("LLM_TEMPERATURE", "0")),
            max_retries=int(os.getenv("LLM_MAX_RETRIES", "2")),
            request_timeout=float(os.getenv("LLM_TIMEOUT", "60")),
            agent_max_steps=int(os.getenv("AGENT_MAX_STEPS", "10")),
            api_key=(os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or os.getenv("GROQ_API_KEY")
                     or os.getenv("OPENROUTER_API_KEY") or os.getenv("DASHSCOPE_API_KEY") or None),
        )
