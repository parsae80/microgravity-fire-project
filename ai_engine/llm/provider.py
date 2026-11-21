from __future__ import annotations

import json
import urllib.error
import urllib.request
from collections.abc import AsyncIterator, Iterator
from typing import Any

from ai_engine.llm.config import LLMConfig


class ProviderError(RuntimeError):
    """Actionable LLM connectivity, configuration, or request failure."""


class LLMProvider:
    """LiteLLM-backed provider with Ollama as the credential-free default."""

    PREFIXES = {"ollama": "ollama_chat", "openai": "openai", "groq": "groq",
                "qwen": "dashscope", "openrouter": "openrouter"}
    # Providers whose API rejects `reasoning_content` on assistant messages in the history
    # (Groq: "property 'reasoning_content' is unsupported"). Others keep it; Ollama, for example,
    # turns it back into the model's `thinking`.
    NO_REASONING_HISTORY = {"groq"}

    def __init__(self, config: LLMConfig | None = None):
        self.config = config or LLMConfig.from_env()

    @property
    def litellm_model(self) -> str:
        prefix = self.PREFIXES.get(self.config.provider)
        if prefix is None:
            raise ProviderError(f"Unsupported LLM_PROVIDER '{self.config.provider}'.")
        model = self.config.model
        # Only skip the prefix when it is already present: provider model IDs such as
        # Groq's "openai/gpt-oss-120b" contain "/" and must still be routed via the prefix.
        if model.startswith(prefix + "/"):
            return model
        return f"{prefix}/{model}"

    def validate(self, *, require_tools: bool = False) -> dict[str, Any]:
        if self.config.provider == "ollama":
            try:
                tags = self._ollama_json("/api/tags")
                names = {m.get("name") for m in tags.get("models", [])}
                if self.config.model not in names and f"{self.config.model}:latest" not in names:
                    raise ProviderError(
                        f"Ollama model '{self.config.model}' is not installed. Run: ollama pull {self.config.model}"
                    )
                info = self._ollama_json("/api/show", {"model": self.config.model})
                capabilities = info.get("capabilities", [])
                if require_tools and "tools" not in capabilities:
                    raise ProviderError(
                        f"Ollama model '{self.config.model}' does not advertise tool calling; select a tool-capable model."
                    )
                return {"available": True, "model": self.config.model, "capabilities": capabilities}
            except ProviderError:
                raise
            except Exception as exc:
                raise ProviderError(
                    f"Cannot reach Ollama at {self.config.ollama_base_url}: {exc}. Start Ollama and check OLLAMA_BASE_URL."
                ) from exc
        if self.config.provider not in self.PREFIXES:
            raise ProviderError(f"Unsupported LLM_PROVIDER '{self.config.provider}'.")
        if not (self.config.api_key or self.config.provider == "ollama"):
            raise ProviderError("Set LLM_API_KEY (or the provider-specific API key) before using a cloud provider.")
        return {"available": True, "model": self.config.model, "capabilities": ["text", "tools"]}

    def _ollama_json(self, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.config.ollama_base_url + path, data=data,
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=min(self.config.request_timeout, 10)) as response:
            return json.loads(response.read().decode())

    def _completion_args(self, **kwargs: Any) -> dict[str, Any]:
        args: dict[str, Any] = {
            "model": self.litellm_model,
            "temperature": self.config.temperature,
            "timeout": self.config.request_timeout,
            "num_retries": self.config.max_retries,
            # Drop settings a model rejects instead of failing the request, e.g. reasoning models
            # such as gpt-6-luna accept only temperature=1 and reject the default of 0.
            "drop_params": True,
            **kwargs,
        }
        if self.config.provider == "ollama":
            args["api_base"] = self.config.ollama_base_url
        elif self.config.api_key:
            args["api_key"] = self.config.api_key
        return args

    def generate(self, messages: list[dict[str, Any]], **kwargs: Any) -> Any:
        try:
            from litellm import completion
            return completion(messages=messages, **self._completion_args(**kwargs))
        except Exception as exc:
            raise ProviderError(f"LLM request failed ({type(exc).__name__}): {exc}") from exc

    async def agenerate(self, messages: list[dict[str, Any]], **kwargs: Any) -> Any:
        try:
            from litellm import acompletion
            return await acompletion(messages=messages, **self._completion_args(**kwargs))
        except Exception as exc:
            raise ProviderError(f"Async LLM request failed ({type(exc).__name__}): {exc}") from exc

    def stream(self, messages: list[dict[str, Any]], **kwargs: Any) -> Iterator[Any]:
        result = self.generate(messages, stream=True, **kwargs)
        yield from result

    async def astream(self, messages: list[dict[str, Any]], **kwargs: Any) -> AsyncIterator[Any]:
        try:
            from litellm import acompletion
            stream = await acompletion(messages=messages, stream=True, **self._completion_args(**kwargs))
            async for event in stream:
                yield event
        except Exception as exc:
            raise ProviderError(f"LLM streaming request failed ({type(exc).__name__}): {exc}") from exc

    def as_langchain_model(self) -> Any:
        """Return the maintained LangChain LiteLLM adapter used by create_agent."""
        try:
            from langchain_litellm import ChatLiteLLM
        except ImportError as exc:
            raise ProviderError("Install langchain-litellm to use LangChain agent orchestration.") from exc

        if self.config.provider not in self.NO_REASONING_HISTORY:
            chat_class = ChatLiteLLM
        else:
            class _NoReasoningHistoryChatLiteLLM(ChatLiteLLM):
                # langchain-litellm >= 0.8 resends each earlier assistant message's `reasoning_content`;
                # this provider rejects it, which fails every request after the model's first reply.
                def _create_message_dicts(self, messages: Any, stop: Any) -> Any:
                    message_dicts, params = super()._create_message_dicts(messages, stop)
                    for message in message_dicts:
                        message.pop("reasoning_content", None)
                    return message_dicts, params

            chat_class = _NoReasoningHistoryChatLiteLLM

        args = {"model": self.litellm_model, "temperature": self.config.temperature,
                "timeout": self.config.request_timeout, "max_retries": self.config.max_retries,
                "model_kwargs": {"drop_params": True}}  # see _completion_args
        if self.config.provider == "ollama":
            args["api_base"] = self.config.ollama_base_url
        elif self.config.api_key:
            args["api_key"] = self.config.api_key
        return chat_class(**args)
