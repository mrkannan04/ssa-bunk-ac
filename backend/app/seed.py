"""Default category and account seeding for SSA BUNK ACCOUNTS."""
from __future__ import annotations

import psycopg

from .security import hash_password


DEFAULT_INCOME_CATEGORIES = [
    ("MS", "quantity_rate", 1),
    ("HSD", "quantity_rate", 2),
    ("RTS DEB", "direct_amount", 3),
    ("PSS DEB", "direct_amount", 4),
    ("ANNA DEB", "direct_amount", 5),
]

DEFAULT_EXPENSE_CATEGORIES = [
    ("OUTSIDE CREDIT", "direct_amount", 1),
    ("TESTING", "direct_amount", 2),
    ("DIGITAL PAY", "direct_amount", 3),
    ("SAP", "direct_amount", 4),
    ("CASH IN HAND", "direct_amount", 5),
    ("EXPENSE", "direct_amount", 6),
]

DEFAULT_DIGITAL_PAY_SUBCATEGORIES = [
    ("PhonePe 1", "direct_amount", 1),
    ("PhonePe 2", "direct_amount", 2),
    ("ISS Machine", "direct_amount", 3),
    ("PhonePe 3", "direct_amount", 4),
]


def seed_default_categories(conn: psycopg.Connection, user_id: int) -> None:
    """Seed default Income, Expense, and Digital Pay subcategories if user has none."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM categories WHERE user_id = %s;",
            (user_id,),
        )
        row = cur.fetchone()
        if row and row["cnt"] > 0:
            return

        for name, calc_type, order in DEFAULT_INCOME_CATEGORIES:
            cur.execute(
                """
                INSERT INTO categories (
                    user_id, name, category_type, calculation_type,
                    parent_category_id, display_order, is_active, is_default
                )
                VALUES (%s, %s, 'income', %s, NULL, %s, TRUE, TRUE);
                """,
                (user_id, name, calc_type, order),
            )

        digital_pay_id = None
        for name, calc_type, order in DEFAULT_EXPENSE_CATEGORIES:
            cur.execute(
                """
                INSERT INTO categories (
                    user_id, name, category_type, calculation_type,
                    parent_category_id, display_order, is_active, is_default
                )
                VALUES (%s, %s, 'expense', %s, NULL, %s, TRUE, TRUE)
                RETURNING id;
                """,
                (user_id, name, calc_type, order),
            )
            inserted = cur.fetchone()
            if name == "DIGITAL PAY" and inserted:
                digital_pay_id = inserted["id"]

        if digital_pay_id is not None:
            for sub_name, calc_type, sub_order in DEFAULT_DIGITAL_PAY_SUBCATEGORIES:
                cur.execute(
                    """
                    INSERT INTO categories (
                        user_id, name, category_type, calculation_type,
                        parent_category_id, display_order, is_active, is_default
                    )
                    VALUES (%s, %s, 'expense', %s, %s, %s, TRUE, TRUE);
                    """,
                    (user_id, sub_name, calc_type, digital_pay_id, sub_order),
                )


def ensure_default_ssa_user(conn: psycopg.Connection) -> None:
    """Create the default 'ssa' bunk account (if missing) and seed its categories."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT id FROM users WHERE LOWER(TRIM(username)) = 'ssa';"
        )
        existing = cur.fetchone()
        if existing:
            seed_default_categories(conn, existing["id"])
            return

        pw_hash = hash_password("195023")
        cur.execute(
            """
            INSERT INTO users (username, name, email, password_hash, bunk_name)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id;
            """,
            ("ssa", "SSA Bunk Manager", "ssa@ssabunk.local", pw_hash, "SSA BUNK ACCOUNTS"),
        )
        created = cur.fetchone()
        if created:
            seed_default_categories(conn, created["id"])
