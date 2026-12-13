"""PostgreSQL connection and transaction helpers for Neon.

- Local persistent server: uses psycopg_pool.ConnectionPool when available.
- Vercel serverless: reuses a warm module-level psycopg.Connection (thread-free)
  and shares one connection per HTTP request between auth and route handlers via get_db().
"""
from __future__ import annotations

from contextlib import contextmanager
import os
from typing import Any, Generator, Optional
import psycopg
from psycopg.pq import TransactionStatus
from psycopg.rows import dict_row

from .config import get_settings

_pool: Optional[Any] = None
_serverless_conn: Optional[psycopg.Connection] = None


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


def _acquire_serverless_conn() -> psycopg.Connection:
    """Return a healthy reusable psycopg connection for warm serverless containers."""
    global _serverless_conn
    if _serverless_conn is not None and not _serverless_conn.closed:
        try:
            if _serverless_conn.info.transaction_status != TransactionStatus.IDLE:
                _serverless_conn.rollback()
            return _serverless_conn
        except Exception:
            try:
                _serverless_conn.close()
            except Exception:
                pass
            _serverless_conn = None

    _serverless_conn = psycopg.connect(
        _get_conninfo(),
        row_factory=dict_row,
        prepare_threshold=None,
        connect_timeout=10,
    )
    return _serverless_conn


def close_pool() -> None:
    """Close the local connection pool cleanly on shutdown."""
    global _pool, _serverless_conn
    if _pool is not None:
        _pool.close()
        _pool = None
    if _serverless_conn is not None:
        try:
            _serverless_conn.close()
        except Exception:
            pass
        _serverless_conn = None


@contextmanager
def get_db_connection() -> Generator[psycopg.Connection, None, None]:
    """Yield a PgBouncer-safe psycopg3 connection."""
    global _serverless_conn
    if not _is_serverless():
        pool = _get_pool()
        if pool is not None:
            with pool.connection() as conn:
                yield conn
            return

    conn = _acquire_serverless_conn()
    try:
        yield conn
    except psycopg.OperationalError:
        # Discard broken/idle-dropped socket so next call reconnects cleanly
        try:
            conn.close()
        except Exception:
            pass
        if _serverless_conn is conn:
            _serverless_conn = None
        raise
    except Exception:
        try:
            if not conn.closed and conn.info.transaction_status != TransactionStatus.IDLE:
                conn.rollback()
        except Exception:
            pass
        raise


def get_db() -> Generator[psycopg.Connection, None, None]:
    """FastAPI per-request dependency so auth and route handlers share one connection."""
    with get_db_connection() as conn:
        yield conn
