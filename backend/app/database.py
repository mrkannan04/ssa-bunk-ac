"""PostgreSQL connection and transaction helpers for Neon (serverless-safe)."""
from __future__ import annotations

from contextlib import contextmanager
from typing import Generator
import psycopg
from psycopg.rows import dict_row

from .config import get_settings


def _get_conninfo() -> str:
    settings = get_settings()
    conninfo = settings.database_url or settings.database_url_unpooled
    if not conninfo:
        raise RuntimeError(
            "DATABASE_URL is not configured. Add DATABASE_URL in Vercel Project Environment Variables."
        )
    return conninfo


def close_pool() -> None:
    """No-op retained for lifespan compatibility (connections close per context)."""
    return None


@contextmanager
def get_db_connection() -> Generator[psycopg.Connection, None, None]:
    """Yield a PgBouncer-safe psycopg3 connection wrapped in a transaction."""
    conninfo = _get_conninfo()
    # prepare_threshold=None disables server-side prepared statements for
    # Neon's PgBouncer transaction pooling (-pooler endpoints).
    with psycopg.connect(
        conninfo,
        row_factory=dict_row,
        prepare_threshold=None,
        connect_timeout=10,
    ) as conn:
        yield conn
