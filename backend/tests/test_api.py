"""Integration & unit tests for SSA BUNK ACCOUNTS FastAPI backend + Neon PostgreSQL."""
from __future__ import annotations

from decimal import Decimal
import uuid
from fastapi.testclient import TestClient

from backend.app.calculations import compute_entry_values, recalculate_account_totals
from backend.app.database import get_db_connection
from backend.app.main import app
from backend.app.security import hash_password
from backend.app.seed import seed_default_categories


def test_decimal_calculations_exact():
    qty, rate, amt = compute_entry_values(
        "quantity_rate", Decimal("1150.53"), Decimal("108.33"), None
    )
    assert qty == Decimal("1150.5300")
    assert rate == Decimal("108.3300")
    assert amt == Decimal("124636.91")

    _, _, amt2 = compute_entry_values(
        "quantity_rate", Decimal("1133.37"), Decimal("100.16"), None
    )
    assert amt2 == Decimal("113518.34")

    totals = recalculate_account_totals(
        [
            ("income", Decimal("124636.91")),
            ("income", Decimal("113518.34")),
            ("income", Decimal("28542.00")),
            ("income", Decimal("5980.00")),
            ("income", Decimal("700000.00")),
            ("income", Decimal("230.00")),
            ("expense", Decimal("36764.00")),
            ("expense", Decimal("2085.00")),
            ("expense", Decimal("40170.00")),
            ("expense", Decimal("52237.00")),
            ("expense", Decimal("5.30")),
            ("expense", Decimal("11646.00")),
        ]
    )
    assert totals.income_total == Decimal("972907.25")
    assert totals.expense_total == Decimal("142907.30")
    assert totals.final_cash == Decimal("829999.95")
    assert totals.bank_cash == Decimal("829999.95")


def test_login_only_and_case_insensitive_ssa():
    with TestClient(app) as client:
        # 1. Registration must be disabled
        reg = client.post(
            "/api/auth/register",
            json={
                "name": "Intruder",
                "email": "intruder@example.com",
                "password": "password123",
            },
        )
        assert reg.status_code == 403

        # 2. Case-insensitive login for 'ssa' / '195023'
        for variant in ("ssa", "SSA", "Ssa", " ssa "):
            res = client.post(
                "/api/auth/login",
                json={"username": variant, "password": "195023"},
            )
            assert res.status_code == 200, res.text
            data = res.json()
            assert data["user"]["username"] == "ssa"
            assert data["access_token"]

        # 3. Wrong password rejected
        bad = client.post(
            "/api/auth/login",
            json={"username": "ssa", "password": "wrongpassword"},
        )
        assert bad.status_code == 401


def test_end_to_end_api_with_neon_postgres():
    unique = uuid.uuid4().hex[:8]
    username = f"test_{unique}"
    email = f"{username}@ssabunk.local"
    password = "TestPassword123!"
    user_id = None

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (username, name, email, password_hash, bunk_name)
                    VALUES (%s, %s, %s, %s, %s)
                    RETURNING id;
                    """,
                    (
                        username,
                        "Test Manager",
                        email,
                        hash_password(password),
                        "SSA BUNK ACCOUNTS",
                    ),
                )
                user_id = cur.fetchone()["id"]
            seed_default_categories(conn, user_id)
            conn.commit()

        with TestClient(app) as client:
            # 1. Health check
            health = client.get("/api/health")
            assert health.status_code == 200
            assert health.json()["database"] == "connected"

            # 2. Login with mixed-case username
            login_res = client.post(
                "/api/auth/login",
                json={"username": username.upper(), "password": password},
            )
            assert login_res.status_code == 200, login_res.text
            token = login_res.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # 3. Verify seeded categories
            cats_res = client.get("/api/categories", headers=headers)
            assert cats_res.status_code == 200
            cats = cats_res.json()
            names = {c["name"] for c in cats}
            assert {"MS", "HSD", "RTS DEB", "PSS DEB", "ANNA DEB"}.issubset(names)
            assert {
                "OUTSIDE CREDIT",
                "TESTING",
                "DIGITAL PAY",
                "SAP",
                "CASH IN HAND",
                "EXPENSE",
                "PhonePe 1",
                "PhonePe 2",
                "ISS Machine",
                "PhonePe 3",
            }.issubset(names)

            # 4. Create a custom income category ("OTHER CREDIT")
            custom_cat = client.post(
                "/api/categories",
                headers=headers,
                json={
                    "name": "OTHER CREDIT",
                    "category_type": "income",
                    "calculation_type": "direct_amount",
                },
            )
            assert custom_cat.status_code == 201
            other_credit_id = custom_cat.json()["id"]

            cat_by_name = {c["name"]: c for c in cats}
            digital_pay_id = cat_by_name["DIGITAL PAY"]["id"]
            phonepe1_id = cat_by_name["PhonePe 1"]["id"]
            phonepe2_id = cat_by_name["PhonePe 2"]["id"]
            iss_id = cat_by_name["ISS Machine"]["id"]
            phonepe3_id = cat_by_name["PhonePe 3"]["id"]

            # 5. Save daily account + verify no double-counting & server-side recalculation
            payload = {
                "account_date": "2026-12-11",
                "notes": "Integration verification entry",
                "overwrite": False,
                "entries": [
                    {
                        "category_id": cat_by_name["MS"]["id"],
                        "category_name": "MS",
                        "calculation_type": "quantity_rate",
                        "entry_type": "income",
                        "quantity": 1150.53,
                        "rate": 108.33,
                        "amount": 999999,
                        "display_order": 1,
                    },
                    {
                        "category_id": cat_by_name["HSD"]["id"],
                        "category_name": "HSD",
                        "calculation_type": "quantity_rate",
                        "entry_type": "income",
                        "quantity": 1133.37,
                        "rate": 100.16,
                        "display_order": 2,
                    },
                    {
                        "category_id": cat_by_name["RTS DEB"]["id"],
                        "category_name": "RTS DEB",
                        "calculation_type": "direct_amount",
                        "entry_type": "income",
                        "amount": 28542,
                        "display_order": 3,
                    },
                    {
                        "category_id": cat_by_name["PSS DEB"]["id"],
                        "category_name": "PSS DEB",
                        "calculation_type": "direct_amount",
                        "entry_type": "income",
                        "amount": 5980,
                        "display_order": 4,
                    },
                    {
                        "category_id": cat_by_name["ANNA DEB"]["id"],
                        "category_name": "ANNA DEB",
                        "calculation_type": "direct_amount",
                        "entry_type": "income",
                        "amount": 700000,
                        "display_order": 5,
                    },
                    {
                        "category_id": other_credit_id,
                        "category_name": "OTHER CREDIT",
                        "calculation_type": "direct_amount",
                        "entry_type": "income",
                        "amount": 230,
                        "display_order": 6,
                    },
                    {
                        "category_id": cat_by_name["OUTSIDE CREDIT"]["id"],
                        "category_name": "OUTSIDE CREDIT",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 36764,
                        "display_order": 1,
                    },
                    {
                        "category_id": cat_by_name["TESTING"]["id"],
                        "category_name": "TESTING",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 2085,
                        "display_order": 2,
                    },
                    {
                        "category_id": digital_pay_id,
                        "category_name": "DIGITAL PAY",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 40170,
                        "display_order": 3,
                    },
                    {
                        "category_id": phonepe1_id,
                        "category_name": "PhonePe 1",
                        "parent_category_id": digital_pay_id,
                        "parent_name": "DIGITAL PAY",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 15000,
                        "display_order": 4,
                    },
                    {
                        "category_id": phonepe2_id,
                        "category_name": "PhonePe 2",
                        "parent_category_id": digital_pay_id,
                        "parent_name": "DIGITAL PAY",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 10000,
                        "display_order": 5,
                    },
                    {
                        "category_id": iss_id,
                        "category_name": "ISS Machine",
                        "parent_category_id": digital_pay_id,
                        "parent_name": "DIGITAL PAY",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 10170,
                        "display_order": 6,
                    },
                    {
                        "category_id": phonepe3_id,
                        "category_name": "PhonePe 3",
                        "parent_category_id": digital_pay_id,
                        "parent_name": "DIGITAL PAY",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 5000,
                        "display_order": 7,
                    },
                    {
                        "category_id": cat_by_name["SAP"]["id"],
                        "category_name": "SAP",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 52237,
                        "display_order": 8,
                    },
                    {
                        "category_id": cat_by_name["CASH IN HAND"]["id"],
                        "category_name": "CASH IN HAND",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 5.30,
                        "display_order": 9,
                    },
                    {
                        "category_id": cat_by_name["EXPENSE"]["id"],
                        "category_name": "EXPENSE",
                        "calculation_type": "direct_amount",
                        "entry_type": "expense",
                        "amount": 11646,
                        "display_order": 10,
                    },
                ],
            }

            create_res = client.post("/api/daily-accounts", headers=headers, json=payload)
            assert create_res.status_code == 201, create_res.text
            saved = create_res.json()
            assert saved["income_total"] == 972907.25
            assert saved["expense_total"] == 142907.30
            assert saved["final_cash"] == 829999.95
            assert saved["bank_cash"] == 829999.95

            # 6. Duplicate date prevention without overwrite=True
            dup_res = client.post("/api/daily-accounts", headers=headers, json=payload)
            assert dup_res.status_code == 409

            # 7. Date lookup
            by_date = client.get("/api/daily-accounts/by-date/2026-12-11", headers=headers)
            assert by_date.status_code == 200
            assert by_date.json()["id"] == saved["id"]

            # 8. Delete custom category & verify historical snapshot remains intact
            del_cat = client.delete(f"/api/categories/{other_credit_id}", headers=headers)
            assert del_cat.status_code == 200
            after_cat_del = client.get(f"/api/daily-accounts/{saved['id']}", headers=headers)
            assert after_cat_del.status_code == 200
            snap_names = {e["category_name_snapshot"] for e in after_cat_del.json()["entries"]}
            assert "OTHER CREDIT" in snap_names

            # 9. Update account with manual bank_cash & verify negative balance
            upd_res = client.put(
                f"/api/daily-accounts/{saved['id']}",
                headers=headers,
                json={
                    "notes": "Updated note",
                    "bank_cash": 5000.0,
                    "entries": [
                        {
                            "category_name": "MS",
                            "calculation_type": "quantity_rate",
                            "entry_type": "income",
                            "quantity": 100,
                            "rate": 100,
                            "display_order": 1,
                        },
                        {
                            "category_name": "EXPENSE",
                            "calculation_type": "direct_amount",
                            "entry_type": "expense",
                            "amount": 12000,
                            "display_order": 1,
                        },
                    ],
                },
            )
            assert upd_res.status_code == 200
            assert upd_res.json()["final_cash"] == -2000.0
            assert upd_res.json()["bank_cash"] == 5000.0

            # 10. Backup export & delete account
            backup = client.get("/api/backup/export", headers=headers)
            assert backup.status_code == 200
            assert len(backup.json()["daily_accounts"]) == 1

            del_acc = client.delete(f"/api/daily-accounts/{saved['id']}", headers=headers)
            assert del_acc.status_code == 200
    finally:
        if user_id is not None:
            with get_db_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM users WHERE id = %s;", (user_id,))
                conn.commit()
