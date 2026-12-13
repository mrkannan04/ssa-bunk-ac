"""PostgreSQL connection and transaction helpers for Neon.

Uses a ConnectionPool in persistent local servers (if psycopg_pool is installed)
and a lightweight thread-free connection on Vercel serverless, sharing one
connection per HTTP request via get_db().
"""
from __future__ import annotations

from contextlib import contextmanager
import os
from typing import Any, Generator, Optional
import psycopg
from psycopg.rows import dict_row

from .config import get_settings

_pool: Optional[Any] = None


def _get_conninfo() -> str:
    settings = get_settings()
    conninfo = settings.database_url or settings.database_url_unpooled
    if not conninfo:
        raise RuntimeError(
            "DATABASE_URL is not configured. Add DATABASE_URL in Vercel Project Environment Variables."
        )
    return conninfo


def _is_serverless() -> bool:
    return bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))


def _get_pool() -> Optional[Any]:
    global _pool
    if _pool is None:
        try:
            from psycopg_pool import ConnectionPool
        except ImportError:
            return None

        _pool = ConnectionPool(
            conninfo=_get_conninfo(),
            min_size=1,
            max_size=5,
            open=True,
            kwargs={
                "row_factory": dict_row,
                "prepare_threshold": None,
                "connect_timeout": 10,
            },
        )
    return _pool


def close_pool() -> None:
    """Close the local connection pool cleanly on shutdown."""
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def get_db_connection() -> Generator[psycopg.Connection, None, None]:
    """Yield a PgBouncer-safe psycopg3 connection."""
    if not _is_serverless():
        pool = _get_pool()
        if pool is not None:
            with pool.connection() as conn:
                yield conn
            return

    with psycopg.connect(
        _get_conninfo(),
        row_factory=dict_row,
        prepare_threshold=None,
        connect_timeout=10,
    ) as conn:
        yield conn


def get_db() -> Generator[psycopg.Connection, None, None]:
    """FastAPI per-request dependency so auth and route handlers share one connection."""
    with get_db_connection() as conn:
        yield conn
