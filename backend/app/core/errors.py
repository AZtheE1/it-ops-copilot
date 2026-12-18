"""Typed application errors and the uniform JSON error envelope."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    """Error that maps cleanly onto the uniform API error response."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 500,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.headers = headers or {}


def get_request_id(request: Request) -> str:
    """Return the request id assigned by middleware (or a safe fallback)."""
    request_id = getattr(request.state, "request_id", None)
    if isinstance(request_id, str) and request_id:
        return request_id
    return "req_unknown"


def error_response(
    *,
    code: str,
    message: str,
    request_id: str,
    status_code: int,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build the uniform error payload from PROJECT_SPEC.md Section 10."""
    payload: dict[str, Any] = {
        "error": {"code": code, "message": message, "request_id": request_id}
    }
    return JSONResponse(status_code=status_code, content=payload, headers=headers)


async def app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    response_headers = dict(exc.headers)
    response_headers.setdefault("X-Request-ID", get_request_id(request))
    return error_response(
        code=exc.code,
        message=exc.message,
        request_id=get_request_id(request),
        status_code=exc.status_code,
        headers=response_headers,
    )


async def validation_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    errors = exc.errors()
    first = errors[0] if errors else {}
    location = ".".join(str(part) for part in first.get("loc", ()) if part != "body")
    detail = first.get("msg", "Invalid request.")
    message = f"Request validation failed: {location + ': ' if location else ''}{detail}"
    return error_response(
        code="VALIDATION_ERROR",
        message=message,
        request_id=get_request_id(request),
        status_code=422,
    )


async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    code_by_status = {
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        401: "UNAUTHORIZED",
        403: "FORBIDDEN",
        429: "RATE_LIMIT_EXCEEDED",
    }
    message = exc.detail if isinstance(exc.detail, str) else "Request failed."
    return error_response(
        code=code_by_status.get(exc.status_code, "HTTP_ERROR"),
        message=message,
        request_id=get_request_id(request),
        status_code=exc.status_code,
        headers=dict(exc.headers or {}),
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    return error_response(
        code="INTERNAL_ERROR",
        message="An unexpected error occurred. Please retry or contact IT support.",
        request_id=get_request_id(request),
        status_code=500,
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach uniform JSON error handlers to the FastAPI app."""
    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
