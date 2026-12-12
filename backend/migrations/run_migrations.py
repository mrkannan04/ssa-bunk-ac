"""Idempotent SQL migration runner for SSA BUNK ACCOUNTS.

Uses DATABASE_URL_UNPOOLED (direct connection) when available, falling back to DATABASE_URL.
"""
from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv
import psycopg


def run_migrations() -> None:
    root_dir = Path(__file__).resolve().parents[2]
    load_dotenv(root_dir / ".env")

    db_url = os.getenv("DATABASE_URL_UNPOOLED") or os.getenv("DATABASE_URL")
    if not db_url:
        raise RuntimeError(
            "DATABASE_URL_UNPOOLED or DATABASE_URL must be set in environment or .env"
        )

    migrations_dir = Path(__file__).resolve().parent
    sql_files = sorted(migrations_dir.glob("*.sql"))
    if not sql_files:
        print("No SQL migration files found.")
        return

    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    filename VARCHAR(255) PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            conn.commit()

            cur.execute("SELECT filename FROM schema_migrations;")
            applied = {row[0] for row in cur.fetchall()}

            for sql_file in sql_files:
                if sql_file.name in applied:
                    print(f"Skipping already applied migration: {sql_file.name}")
                    continue

                print(f"Applying migration: {sql_file.name}")
                sql_text = sql_file.read_text(encoding="utf-8")
                cur.execute(sql_text)
                cur.execute(
                    "INSERT INTO schema_migrations (filename) VALUES (%s) ON CONFLICT DO NOTHING;",
                    (sql_file.name,),
                )
                conn.commit()
                print(f"Applied: {sql_file.name}")


if __name__ == "__main__":
    run_migrations()
