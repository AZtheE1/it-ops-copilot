"""Provider interfaces, Gemini embedding provider, and Groq chat provider."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import AppError

GEMINI_EMBEDDING_DIM = 768
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_INPUT_COST_PER_MILLION = 0.59
GROQ_OUTPUT_COST_PER_MILLION = 0.79

ChatResult = tuple[str, int, int, float]


class EmbeddingProvider(ABC):
    """Interface for text embedding providers."""

    @abstractmethod
    async def embed(self, text: str) -> list[float]:
        """Return a 768-dimension embedding vector for `text`."""


class ChatProvider(ABC):
    """Interface for grounded chat generation providers."""

    @abstractmethod
    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.1,
        max_output_tokens: int = 500,
    ) -> ChatResult:
        """Return `(reply_text, prompt_tokens, completion_tokens, estimated_cost_usd)`."""


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Gemini REST embedding provider with a hard 768-dimension contract."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 15.0,
        client: httpx.AsyncClient | None = None,
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> None:
        settings = get_settings()
        self._api_key = api_key if api_key is not None else settings.gemini_api_key
        self._model = model or settings.gemini_embed_model or "gemini-embedding-001"
        self._timeout = timeout
        self._client = client
        self._task_type = task_type

    async def embed(self, text: str) -> list[float]:
        api_key = self._api_key.strip()
        if not api_key:
            raise AppError(
                "EMBEDDING_PROVIDER_ERROR",
                "Gemini is not configured. Set GEMINI_API_KEY in backend/.env.",
                status_code=503,
            )

        url = f"{GEMINI_API_BASE}/models/{self._model}:embedContent"
        # `gemini-embedding-001` defaults to 3072 dims, so the request must
        # explicitly pin `outputDimensionality` to 768 to match `vector(768)`.
        payload: dict[str, Any] = {
            "model": f"models/{self._model}",
            "content": {"parts": [{"text": text}]},
            "taskType": self._task_type,
            "outputDimensionality": GEMINI_EMBEDDING_DIM,
        }
        headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}

        try:
            if self._client is not None:
                response = await self._client.post(url, json=payload, headers=headers)
            else:
                async with httpx.AsyncClient(timeout=self._timeout) as client:
                    response = await client.post(url, json=payload, headers=headers)
            response.raise_for_status()
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise AppError(
                "EMBEDDING_PROVIDER_ERROR",
                "Gemini embedding request failed.",
                status_code=503,
            ) from exc

        return _extract_and_validate_vector(data)


class GroqChatProvider(ChatProvider):
    """Groq OpenAI-compatible chat provider with one retry on transient failures."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 15.0,
        client: httpx.AsyncClient | None = None,
        max_retries: int = 1,
    ) -> None:
        settings = get_settings()
        self._api_key = api_key if api_key is not None else settings.groq_api_key
        self._model = model or settings.groq_model or "llama-3.3-70b-versatile"
        self._timeout = timeout
        self._client = client
        self._max_retries = max(0, max_retries)

    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.1,
        max_output_tokens: int = 500,
    ) -> ChatResult:
        api_key = self._api_key.strip()
        if not api_key:
            raise AppError(
                "LLM_UNAVAILABLE",
                "Groq is not configured. Set GROQ_API_KEY in backend/.env.",
                status_code=503,
            )

        payload: dict[str, Any] = {
            "model": self._model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_output_tokens,
        }
        auth_scheme = "Bearer"
        headers = {
            "Authorization": f"{auth_scheme} {api_key}",
            "Content-Type": "application/json",
        }

        attempts = self._max_retries + 1
        for attempt in range(attempts):
            try:
                if self._client is not None:
                    response = await self._client.post(
                        GROQ_CHAT_COMPLETIONS_URL,
                        json=payload,
                        headers=headers,
                    )
                else:
                    async with httpx.AsyncClient(timeout=self._timeout) as client:
                        response = await client.post(
                            GROQ_CHAT_COMPLETIONS_URL,
                            json=payload,
                            headers=headers,
                        )
            except httpx.HTTPError as exc:
                if attempt < self._max_retries:
                    continue
                raise AppError(
                    "LLM_UNAVAILABLE",
                    "Groq chat request failed.",
                    status_code=503,
                ) from exc

            if _is_transient_status(response.status_code):
                if attempt < self._max_retries:
                    continue
                raise AppError(
                    "LLM_UNAVAILABLE",
                    "Groq chat service is temporarily unavailable. Please retry shortly.",
                    status_code=503,
                )

            if response.status_code >= 400:
                raise AppError(
                    "LLM_UNAVAILABLE",
                    "Groq chat request was rejected.",
                    status_code=503,
                )

            return _parse_groq_response(response)

        raise AppError(
            "LLM_UNAVAILABLE",
            "Groq chat request failed.",
            status_code=503,
        )


def _is_transient_status(status_code: int) -> bool:
    return status_code == 429 or 500 <= status_code < 600


def _parse_groq_response(response: httpx.Response) -> ChatResult:
    try:
        data = response.json()
    except ValueError as exc:
        raise AppError(
            "LLM_UNAVAILABLE",
            "Groq returned an invalid response.",
            status_code=503,
        ) from exc

    choices = data.get("choices") if isinstance(data, dict) else None
    first = choices[0] if isinstance(choices, list) and choices else None
    message = first.get("message") if isinstance(first, dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise AppError(
            "LLM_UNAVAILABLE",
            "Groq returned an empty or malformed reply.",
            status_code=503,
        )

    usage = data.get("usage") if isinstance(data, dict) else None
    prompt_tokens = _usage_tokens(usage, "prompt_tokens")
    completion_tokens = _usage_tokens(usage, "completion_tokens")
    estimated_cost_usd = round(
        prompt_tokens / 1_000_000 * GROQ_INPUT_COST_PER_MILLION
        + completion_tokens / 1_000_000 * GROQ_OUTPUT_COST_PER_MILLION,
        6,
    )
    return (
        content.strip(),
        prompt_tokens,
        completion_tokens,
        estimated_cost_usd,
    )


def _usage_tokens(usage: Any, key: str) -> int:
    if not isinstance(usage, dict):
        return 0
    value = usage.get(key)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return 0
    if value < 0:
        return 0
    return int(value)


def _extract_and_validate_vector(data: Any) -> list[float]:
    embedding = data.get("embedding") if isinstance(data, dict) else None
    values = embedding.get("values") if isinstance(embedding, dict) else None
    if not isinstance(values, list):
        raise TypeError("Gemini response did not include embedding.values")
    if len(values) != GEMINI_EMBEDDING_DIM:
        raise ValueError(
            f"Expected a {GEMINI_EMBEDDING_DIM}-dim embedding, got {len(values)}"
        )
    try:
        return [float(value) for value in values]
    except (TypeError, ValueError) as exc:
        raise ValueError("Gemini embedding contained non-numeric values") from exc
