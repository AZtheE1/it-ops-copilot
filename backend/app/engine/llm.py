"""Provider interfaces and the Gemini embedding provider.

v0.1 wires embeddings only (Gemini `gemini-embedding-001`, pinned to 768 dims
via `outputDimensionality: 768` in the `embedContent` request).
Groq chat generation is implemented against the `ChatProvider` interface in v0.2.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import AppError

GEMINI_EMBEDDING_DIM = 768
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"


class EmbeddingProvider(ABC):
    """Interface for text embedding providers."""

    @abstractmethod
    async def embed(self, text: str) -> list[float]:
        """Return a 768-dimension embedding vector for `text`."""


class ChatProvider(ABC):
    """Interface for chat generation providers (Groq implementation lands in v0.2)."""

    @abstractmethod
    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float = 0.1,
        max_output_tokens: int = 500,
    ) -> str:
        """Generate a grounded assistant reply from chat messages."""


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Gemini REST embedding provider with a hard 768-dimension contract."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 15.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        settings = get_settings()
        self._api_key = api_key if api_key is not None else settings.gemini_api_key
        self._model = model or settings.gemini_embed_model or "gemini-embedding-001"
        self._timeout = timeout
        self._client = client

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
            "taskType": "RETRIEVAL_DOCUMENT",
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
