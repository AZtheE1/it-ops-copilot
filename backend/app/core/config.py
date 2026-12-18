"""Typed environment settings.

Provider and database keys are optional at import time so the offline unit test
suite can run without a `.env` file. They are validated at call time by
`require_supabase()` / `require_gemini()` (and `require_groq()` from v0.2).
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.errors import AppError

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from `backend/.env` and process env vars."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    gemini_api_key: str = ""
    gemini_embed_model: str = "gemini-embedding-001"
    default_domain_id: str = "enterprise_it"
    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse the comma-separated CORS allowlist into a list of origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def require_supabase(self) -> tuple[str, str]:
        """Return (url, service_role_key) or raise a typed 503 error."""
        url = self.supabase_url.strip()
        key = self.supabase_service_role_key.strip()
        if not url or not key:
            raise AppError(
                "DATABASE_UNAVAILABLE",
                "Supabase is not configured. Set SUPABASE_URL and "
                "SUPABASE_SERVICE_ROLE_KEY in backend/.env.",
                status_code=503,
            )
        return url, key

    def require_gemini(self) -> tuple[str, str]:
        """Return (api_key, embed_model) or raise a typed 503 error."""
        api_key = self.gemini_api_key.strip()
        if not api_key:
            raise AppError(
                "EMBEDDING_PROVIDER_ERROR",
                "Gemini is not configured. Set GEMINI_API_KEY in backend/.env.",
                status_code=503,
            )
        model = self.gemini_embed_model.strip() or "gemini-embedding-001"
        return api_key, model

    def require_groq(self) -> tuple[str, str]:
        """Return (api_key, chat_model) or raise a typed 503 error (used from v0.2)."""
        api_key = self.groq_api_key.strip()
        if not api_key:
            raise AppError(
                "LLM_PROVIDER_ERROR",
                "Groq is not configured. Set GROQ_API_KEY in backend/.env.",
                status_code=503,
            )
        model = self.groq_model.strip() or "llama-3.3-70b-versatile"
        return api_key, model


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the cached settings instance."""
    return Settings()


def clear_settings_cache() -> None:
    """Clear the settings cache (used by tests that patch the environment)."""
    get_settings.cache_clear()
