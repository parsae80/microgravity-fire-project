"""Which LLM answers a chat message, and in what fallback order.

Policy (all numbers are environment settings):
- A user's first ``POLICY_PRIMARY_MESSAGES`` messages (default 5) go to the primary model
  (``LLM_PROVIDER`` / ``LLM_MODEL`` / ``LLM_API_KEY``, e.g. OpenAI gpt-6-luna).
- Later messages go to Groq (``GROQ_MODEL``), trying each key in ``GROQ_API_KEYS`` in order.
- Any error (quota used up, rate limit, 400, timeout, ...) moves on to the next model in the
  chain; the primary model is the last resort for Groq messages, and Groq the backup for
  primary messages.

The chain for the current request is put in ``MODEL_CHAIN`` by the API route; the
orchestrator reads it when it builds the agent. Without one, the agent uses ``LLMConfig.from_env()``.
"""

from __future__ import annotations

import os
from contextvars import ContextVar

from ai_engine.llm.config import LLMConfig

MODEL_CHAIN: ContextVar[list[LLMConfig] | None] = ContextVar("MODEL_CHAIN", default=None)


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def primary_messages() -> int:
    return max(0, _int("POLICY_PRIMARY_MESSAGES", 5))


def groq_configs(base: LLMConfig) -> list[LLMConfig]:
    """One config per Groq key in GROQ_API_KEYS (comma-separated), in the order given."""
    keys = [k.strip() for k in os.getenv("GROQ_API_KEYS", "").split(",") if k.strip()]
    model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
    # Each fallback is tried once: retrying a key whose quota is used up only delays the next one.
    return [base.model_copy(update={"provider": "groq", "model": model, "api_key": key, "max_retries": 0})
            for key in keys]


def model_chain(messages_used: int, base: LLMConfig | None = None) -> list[LLMConfig]:
    """The ordered models to try for a user who has already sent ``messages_used`` messages."""
    base = base or LLMConfig.from_env()
    primary = base.model_copy(update={"max_retries": 0})
    groq = groq_configs(base)
    if not groq:
        return [base]
    if messages_used < primary_messages():
        return [primary, *groq]
    return [*groq, primary]


def describe(config: LLMConfig) -> str:
    """A label that is safe to log or return: provider, model and the key's last 4 characters."""
    tail = f" …{config.api_key[-4:]}" if config.api_key else ""
    return f"{config.provider}/{config.model}{tail}"
