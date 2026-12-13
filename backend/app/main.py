"""FastAPI main application entry point for SSA BUNK ACCOUNTS."""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any, Dict

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .database import close_pool, get_db_connection
from .routers import auth, categories, daily_accounts, export_backup
from .seed import ensure_default_ssa_user


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        with get_db_connection() as conn:
            ensure_default_ssa_user(conn)
            conn.commit()
    except Exception:
        # Avoid crashing cold start if env vars are not yet configured; /api/health reports status
        pass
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

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content={"detail": f"Server error: {type(exc).__name__}: {exc}"},
        )

    @app.get("/api/health", tags=["health"])
    def health_check() -> Dict[str, Any]:
        has_db_env = bool(settings.database_url or settings.database_url_unpooled)
        try:
            with get_db_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT 1;")
                    cur.fetchone()
            return {
                "status": "ok",
                "database": "connected",
                "db_env_configured": has_db_env,
                "app": settings.app_name,
            }
        except Exception as exc:
            return {
                "status": "error",
                "database": "disconnected",
                "db_env_configured": has_db_env,
                "error": f"{type(exc).__name__}: {exc}",
                "app": settings.app_name,
            }

    return app


app = create_app()
