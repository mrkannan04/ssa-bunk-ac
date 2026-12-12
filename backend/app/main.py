"""FastAPI main application entry point for SSA BUNK ACCOUNTS."""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import close_pool, get_db_connection
from .routers import auth, categories, daily_accounts, export_backup
from .seed import ensure_default_ssa_user


@asynccontextmanager
async def lifespan(_app: FastAPI):
    with get_db_connection() as conn:
        ensure_default_ssa_user(conn)
        conn.commit()
    yield
    close_pool()


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        description="Production API for SSA BUNK ACCOUNTS daily petrol bunk accounting",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(categories.router)
    app.include_router(daily_accounts.router)
    app.include_router(export_backup.router)

    @app.get("/api/health", tags=["health"])
    def health_check() -> Dict[str, str]:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
                cur.fetchone()
        return {"status": "ok", "database": "connected", "app": settings.app_name}

    return app


app = create_app()
