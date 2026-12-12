"""PostgreSQL connection pool and transaction helpers for Neon."""
from __future__ import annotations

from contextlib import contextmanager
from typing import Generator, Optional
import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import get_settings

_pool: Optional[ConnectionPool] = None


def get_pool() -> ConnectionPool:
    """Lazily create a PgBouncer-safe psycopg3 connection pool."""
    global _pool
    if _pool is None:
        settings = get_settings()
        conninfo = settings.database_url or settings.database_url_unpooled
        if not conninfo:
            raise RuntimeError(
                "DATABASE_URL is not configured. Set DATABASE_URL in environment."
            )
        # prepare_threshold=None disables server-side prepared statements for
        # Neon's PgBouncer transaction pooling (-pooler endpoints).
        _pool = ConnectionPool(
            conninfo=conninfo,
            min_size=0,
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
    """Close the connection pool cleanly on shutdown."""
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def get_db_connection() -> Generator[psycopg.Connection, None, None]:
    """Yield a pooled connection wrapped in an automatic transaction."""
    pool = get_pool()
    with pool.connection() as conn:
        yield conn
