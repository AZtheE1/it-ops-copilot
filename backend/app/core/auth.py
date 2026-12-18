"""Supabase JWT verification and server-side role resolution."""

from __future__ import annotations

from typing import Annotated, Any, Literal

import structlog
from fastapi import Header
from pydantic import BaseModel, ConfigDict

from app.core import supabase_client
from app.core.errors import AppError

logger = structlog.get_logger("it_ops_copilot.auth")

Role = Literal["employee", "it_admin"]


class AuthenticatedUser(BaseModel):
    """Verified caller identity resolved from a Supabase JWT and `profiles`."""

    model_config = ConfigDict(frozen=True)

    user_id: str
    email: str | None = None
    role: Role = "employee"


def _unauthorized() -> AppError:
    return AppError(
        "UNAUTHORIZED",
        "A valid authentication token is required.",
        status_code=401,
    )


def _extract_token(authorization: str | None) -> str:
    if not isinstance(authorization, str):
        raise _unauthorized()
    scheme, _, token = authorization.strip().partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token or any(ch.isspace() for ch in token):
        raise _unauthorized()
    return token


def _verified_user_identity(client: Any, token: str) -> tuple[str, str | None]:
    """Verify the JWT with Supabase Auth (never decode without verification)."""
    try:
        response = client.auth.get_user(token)
    except AppError:
        raise
    except Exception as exc:
        logger.info(
            "jwt_verification_failed",
            error_type=type(exc).__name__,
        )
        raise _unauthorized() from exc

    auth_user = getattr(response, "user", None)
    if auth_user is None and isinstance(response, dict):
        auth_user = response.get("user")

    if isinstance(auth_user, dict):
        user_id = auth_user.get("id")
        email = auth_user.get("email")
    else:
        user_id = getattr(auth_user, "id", None)
        email = getattr(auth_user, "email", None)

    if not isinstance(user_id, str) or not user_id.strip():
        raise _unauthorized()
    return user_id.strip(), email if isinstance(email, str) else None


def _lookup_role(client: Any, user_id: str) -> Role:
    """Read `profiles.role` server-side; default to least-privilege employee."""
    try:
        response = (
            client.table("profiles")
            .select("role")
            .eq("id", user_id)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - fail closed to employee on lookup errors
        logger.warning(
            "profile_role_lookup_failed",
            user_id=user_id,
            error_type=type(exc).__name__,
        )
        return "employee"

    rows = getattr(response, "data", None) or []
    if rows and isinstance(rows[0], dict):
        raw_role = rows[0].get("role")
        if raw_role == "it_admin":
            return "it_admin"
        if raw_role == "employee":
            return "employee"
    return "employee"


def get_current_user(
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> AuthenticatedUser:
    """FastAPI dependency: verify the bearer JWT and resolve the caller's role."""
    token = _extract_token(authorization)
    client = supabase_client.get_supabase_client()
    user_id, email = _verified_user_identity(client, token)
    role = _lookup_role(client, user_id)
    return AuthenticatedUser(user_id=user_id, email=email, role=role)


def require_admin(user: AuthenticatedUser) -> AuthenticatedUser:
    """Return the caller if `it_admin`, otherwise raise a typed 403."""
    if user.role != "it_admin":
        logger.warning(
            "admin_access_denied",
            user_id=user.user_id,
            role=user.role,
        )
        raise AppError(
            "FORBIDDEN",
            "Administrator access is required for this resource.",
            status_code=403,
        )
    return user
