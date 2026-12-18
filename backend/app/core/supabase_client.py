"""Supabase client factories.

Backend-only factories use the `service_role` key and must never be exposed to
the frontend. A user-scoped JWT factory is not needed until v0.3.
"""

from __future__ import annotations

from app.core.config import get_settings
from supabase import Client, create_client


def get_supabase_client() -> Client:
    """Build a Supabase client authenticated with the service_role key."""
    url, service_role_key = get_settings().require_supabase()
    return create_client(url, service_role_key)
