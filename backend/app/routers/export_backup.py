"""Full account data backup export endpoint."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends

from ..database import get_db_connection
from ..security import get_current_user

router = APIRouter(prefix="/api/backup", tags=["backup"])


@router.get("/export")
def export_full_backup(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Export all categories, daily accounts, entries, and audit logs for the current user."""
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, category_type, calculation_type, parent_category_id,
                       display_order, is_active, is_default, created_at
                FROM categories
                WHERE user_id = %s
                ORDER BY id ASC;
                """,
                (current_user["id"],),
            )
            categories = cur.fetchall()

            cur.execute(
                """
                SELECT id, account_date, income_total, expense_total, final_cash,
                       bank_cash, notes, created_at, updated_at
                FROM daily_accounts
                WHERE user_id = %s
                ORDER BY account_date DESC;
                """,
                (current_user["id"],),
            )
            accounts = cur.fetchall()

            cur.execute(
                """
                SELECT de.id, de.daily_account_id, de.category_id,
                       de.category_name_snapshot, de.parent_category_id,
                       de.parent_name_snapshot, de.calculation_type_snapshot,
                       de.entry_type, de.quantity, de.rate, de.amount, de.display_order
                FROM daily_entries de
                JOIN daily_accounts da ON da.id = de.daily_account_id
                WHERE da.user_id = %s
                ORDER BY de.daily_account_id ASC, de.display_order ASC, de.id ASC;
                """,
                (current_user["id"],),
            )
            entries = cur.fetchall()

            cur.execute(
                """
                SELECT id, daily_account_id, account_date, action, description, created_at
                FROM audit_logs
                WHERE user_id = %s
                ORDER BY created_at DESC
                LIMIT 500;
                """,
                (current_user["id"],),
            )
            audit_logs = cur.fetchall()

    return {
        "application": "SSA BUNK ACCOUNTS",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "user": {
            "id": current_user["id"],
            "username": current_user.get("username", ""),
            "name": current_user["name"],
            "email": current_user.get("email"),
            "bunk_name": current_user["bunk_name"],
        },
        "categories": categories,
        "daily_accounts": accounts,
        "daily_entries": entries,
        "audit_logs": audit_logs,
    }
