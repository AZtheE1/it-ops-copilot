"""Shared pytest setup: isolate in-memory rate-limit state per test."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.engine.router import clear_rules_cache
from app.main import limiter


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    limiter.reset()
    clear_rules_cache()
    yield
    limiter.reset()
    clear_rules_cache()
