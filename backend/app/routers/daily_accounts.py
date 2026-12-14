"""Daily account CRUD, date lookup, server-side recalculation, and audit log routes."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status
import psycopg

from ..calculations import compute_entry_values, recalculate_account_totals
from ..database import get_db, get_db_connection
from ..schemas import (
    AuditLogOut,
    CategoryOut,
    DailyAccountDetailOut,
    DailyAccountListResponse,
    DailyAccountSave,
    DailyAccountSummaryOut,
    DailyAccountUpdate,
    DailyEntryBootstrapOut,
    DailyEntryInput,
    DailyEntryOut,
    DashboardOverviewOut,
)
from ..security import get_current_user

router = APIRouter(prefix="/api/daily-accounts", tags=["daily-accounts"])


def get_today_ist() -> date:
    """Return today's date in India Standard Time (Asia/Kolkata)."""
    try:
        tz = ZoneInfo("Asia/Kolkata")
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=5, minutes=30))
    return datetime.now(tz).date()


def _serialize_entry(row: Dict[str, Any]) -> DailyEntryOut:
    return DailyEntryOut(
        id=row["id"],
        daily_account_id=row["daily_account_id"],
        category_id=row["category_id"],
        category_name_snapshot=row["category_name_snapshot"],
        parent_category_id=row["parent_category_id"],
        parent_name_snapshot=row["parent_name_snapshot"],
        calculation_type_snapshot=row["calculation_type_snapshot"],
        entry_type=row["entry_type"],
        quantity=float(row["quantity"]) if row["quantity"] is not None else None,
        rate=float(row["rate"]) if row["rate"] is not None else None,
        amount=float(row["amount"]),
        display_order=row["display_order"],
    )


def _serialize_account_summary(row: Dict[str, Any]) -> DailyAccountSummaryOut:
    return DailyAccountSummaryOut(
        id=row["id"],
        user_id=row["user_id"],
        account_date=row["account_date"],
        income_total=float(row["income_total"]),
        expense_total=float(row["expense_total"]),
        final_cash=float(row["final_cash"]),
        bank_cash=float(row["bank_cash"]),
        notes=row["notes"] or "",
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def _fetch_account_detail(
    conn: psycopg.Connection, user_id: int, account_id: int
) -> Optional[DailyAccountDetailOut]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, user_id, account_date, income_total, expense_total,
                   final_cash, bank_cash, notes, created_at, updated_at
            FROM daily_accounts
            WHERE id = %s AND user_id = %s;
            """,
            (account_id, user_id),
        )
        acc = cur.fetchone()
        if not acc:
            return None

        cur.execute(
            """
            SELECT id, daily_account_id, category_id, category_name_snapshot,
                   parent_category_id, parent_name_snapshot, calculation_type_snapshot,
                   entry_type, quantity, rate, amount, display_order
            FROM daily_entries
            WHERE daily_account_id = %s
            ORDER BY entry_type ASC, display_order ASC, id ASC;
            """,
            (account_id,),
        )
        entries = cur.fetchall()

    summary = _serialize_account_summary(acc)
    return DailyAccountDetailOut(
        **summary.model_dump(),
        entries=[_serialize_entry(e) for e in entries],
    )


def _prepare_entries(
    conn: psycopg.Connection,
    user_id: int,
    raw_entries: List[DailyEntryInput],
    manual_bank_cash: Optional[Decimal] = None,
) -> Tuple[List[Dict[str, Any]], Decimal, Decimal, Decimal, Decimal]:
    """Validate entries, prevent parent+child double counting, and recompute totals."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, name, category_type, calculation_type, parent_category_id
            FROM categories
            WHERE user_id = %s;
            """,
            (user_id,),
        )
        cat_rows = cur.fetchall()

    cat_map = {r["id"]: r for r in cat_rows}

    # Identify parent IDs that have at least one child entry in the submission
    submitted_parent_ids = set()
    for item in raw_entries:
        p_id = item.parent_category_id
        if p_id is None and item.category_id in cat_map:
            p_id = cat_map[item.category_id]["parent_category_id"]
        if p_id is not None:
            submitted_parent_ids.add(p_id)

    prepared: List[Dict[str, Any]] = []
    totals_input: List[Tuple[str, Decimal]] = []

    for idx, item in enumerate(raw_entries):
        # Prevent double-counting: if this row is a parent summary whose children
        # are already submitted as individual entries, skip the parent summary row.
        if item.category_id is not None and item.category_id in submitted_parent_ids:
            continue

        resolved_category_id: Optional[int] = None
        resolved_parent_id: Optional[int] = item.parent_category_id
        resolved_parent_name: Optional[str] = item.parent_name
        resolved_entry_type = item.entry_type
        resolved_calc_type = item.calculation_type
        resolved_name = item.category_name

        if item.category_id is not None and item.category_id in cat_map:
            cat = cat_map[item.category_id]
            resolved_category_id = cat["id"]
            resolved_entry_type = cat["category_type"]
            if cat["parent_category_id"] is not None:
                resolved_parent_id = cat["parent_category_id"]
                parent_cat = cat_map.get(resolved_parent_id)
                if parent_cat:
                    resolved_parent_name = parent_cat["name"]

        if resolved_parent_id is not None and resolved_parent_id not in cat_map:
            resolved_parent_id = None

        try:
            qty, rt, amt = compute_entry_values(
                resolved_calc_type, item.quantity, item.rate, item.amount
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{resolved_name}: {exc}",
            ) from exc

        prepared.append(
            {
                "category_id": resolved_category_id,
                "category_name_snapshot": resolved_name,
                "parent_category_id": resolved_parent_id,
                "parent_name_snapshot": resolved_parent_name,
                "calculation_type_snapshot": resolved_calc_type,
                "entry_type": resolved_entry_type,
                "quantity": qty,
                "rate": rt,
                "amount": amt,
                "display_order": item.display_order if item.display_order else idx + 1,
            }
        )
        totals_input.append((resolved_entry_type, amt))

    totals = recalculate_account_totals(totals_input, manual_bank_cash=manual_bank_cash)
    return (
        prepared,
        totals.income_total,
        totals.expense_total,
        totals.final_cash,
        totals.bank_cash,
    )


def _replace_entries(
    conn: psycopg.Connection, account_id: int, prepared: List[Dict[str, Any]]
) -> None:
    with conn.cursor() as cur:
        cur.execute("DELETE FROM daily_entries WHERE daily_account_id = %s;", (account_id,))
        for entry in prepared:
            cur.execute(
                """
                INSERT INTO daily_entries (
                    daily_account_id, category_id, category_name_snapshot,
                    parent_category_id, parent_name_snapshot,
                    calculation_type_snapshot, entry_type,
                    quantity, rate, amount, display_order
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s);
                """,
                (
                    account_id,
                    entry["category_id"],
                    entry["category_name_snapshot"],
                    entry["parent_category_id"],
                    entry["parent_name_snapshot"],
                    entry["calculation_type_snapshot"],
                    entry["entry_type"],
                    entry["quantity"],
                    entry["rate"],
                    entry["amount"],
                    entry["display_order"],
                ),
            )


@router.get("/summary", response_model=DashboardOverviewOut)
def get_dashboard_overview(
    current_user: Dict[str, Any] = Depends(get_current_user),
    conn: psycopg.Connection = Depends(get_db),
) -> DashboardOverviewOut:
    today_ist = get_today_ist()
    month_start = today_ist.replace(day=1)

    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, user_id, account_date, income_total, expense_total,
                   final_cash, bank_cash, notes, created_at, updated_at
            FROM daily_accounts
            WHERE user_id = %s
            ORDER BY account_date DESC
            LIMIT 10;
            """,
            (current_user["id"],),
        )
        recent_rows = cur.fetchall()

        cur.execute(
            """
            SELECT
                COUNT(*) AS total_records,
                COALESCE(SUM(CASE WHEN account_date >= %s AND account_date <= %s THEN income_total ELSE 0 END), 0) AS month_income,
                COALESCE(SUM(CASE WHEN account_date >= %s AND account_date <= %s THEN expense_total ELSE 0 END), 0) AS month_expense,
                COALESCE(SUM(CASE WHEN account_date >= %s AND account_date <= %s THEN final_cash ELSE 0 END), 0) AS month_net
            FROM daily_accounts
            WHERE user_id = %s;
            """,
            (
                month_start,
                today_ist,
                month_start,
                today_ist,
                month_start,
                today_ist,
                current_user["id"],
            ),
        )
        agg = cur.fetchone()

    latest_detail = (
        _fetch_account_detail(conn, current_user["id"], recent_rows[0]["id"])
        if recent_rows
        else None
    )

    today_match = next((r for r in recent_rows if r["account_date"] == today_ist), None)
    if today_match and latest_detail and today_match["id"] == latest_detail.id:
        today_detail = latest_detail
    elif today_match:
        today_detail = _fetch_account_detail(conn, current_user["id"], today_match["id"])
    else:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id FROM daily_accounts WHERE user_id = %s AND account_date = %s;",
                (current_user["id"], today_ist),
            )
            today_row = cur.fetchone()
        today_detail = (
            _fetch_account_detail(conn, current_user["id"], today_row["id"])
            if today_row
            else None
        )

    return DashboardOverviewOut(
        today_ist=today_ist,
        latest_account=latest_detail,
        today_account=today_detail,
        recent_accounts=[_serialize_account_summary(r) for r in recent_rows],
        total_records=agg["total_records"] if agg else 0,
        month_income_total=float(agg["month_income"]) if agg else 0.0,
        month_expense_total=float(agg["month_expense"]) if agg else 0.0,
        month_net_cash=float(agg["month_net"]) if agg else 0.0,
    )


@router.get("/audit-logs/recent", response_model=List[AuditLogOut])
def get_recent_audit_logs(
    limit: int = Query(default=30, ge=1, le=200),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> List[AuditLogOut]:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, daily_account_id, account_date, action, description, created_at
                FROM audit_logs
                WHERE user_id = %s
                ORDER BY created_at DESC
                LIMIT %s;
                """,
                (current_user["id"], limit),
            )
            rows = cur.fetchall()
    return [AuditLogOut(**r) for r in rows]


@router.get("/entry-bootstrap/{account_date}", response_model=DailyEntryBootstrapOut)
def get_entry_bootstrap(
    account_date: date,
    current_user: Dict[str, Any] = Depends(get_current_user),
    conn: psycopg.Connection = Depends(get_db),
) -> DailyEntryBootstrapOut:
    """Return all categories and any saved daily account for account_date in one round-trip."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, user_id, name, category_type, calculation_type,
                   parent_category_id, display_order, is_active, is_default,
                   created_at, updated_at
            FROM categories
            WHERE user_id = %s
            ORDER BY category_type ASC,
                     COALESCE(parent_category_id, 0) ASC,
                     display_order ASC,
                     id ASC;
            """,
            (current_user["id"],),
        )
        cat_rows = cur.fetchall()

        cur.execute(
            """
            SELECT id
            FROM daily_accounts
            WHERE user_id = %s AND account_date = %s;
            """,
            (current_user["id"], account_date),
        )
        acc_row = cur.fetchone()

    account_detail = (
        _fetch_account_detail(conn, current_user["id"], acc_row["id"])
        if acc_row
        else None
    )
    return DailyEntryBootstrapOut(
        categories=[CategoryOut(**r) for r in cat_rows],
        account=account_detail,
    )


@router.get("/by-date/{account_date}", response_model=DailyAccountDetailOut)
def get_account_by_date(
    account_date: date,
    current_user: Dict[str, Any] = Depends(get_current_user),
    conn: psycopg.Connection = Depends(get_db),
) -> DailyAccountDetailOut:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id
            FROM daily_accounts
            WHERE user_id = %s AND account_date = %s;
            """,
            (current_user["id"], account_date),
        )
        row = cur.fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No daily account found for {account_date.isoformat()}.",
        )
    detail = _fetch_account_detail(conn, current_user["id"], row["id"])

    if not detail:
        raise HTTPException(status_code=404, detail="Daily account not found.")
    return detail


@router.get("", response_model=DailyAccountListResponse)
def list_daily_accounts(
    search_date: Optional[date] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> DailyAccountListResponse:
    conditions = ["user_id = %s"]
    params: List[Any] = [current_user["id"]]

    if search_date is not None:
        conditions.append("account_date = %s")
        params.append(search_date)
    if start_date is not None:
        conditions.append("account_date >= %s")
        params.append(start_date)
    if end_date is not None:
        conditions.append("account_date <= %s")
        params.append(end_date)

    where_sql = " AND ".join(conditions)

    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"SELECT COUNT(*) AS cnt FROM daily_accounts WHERE {where_sql};",
                tuple(params),
            )
            count_row = cur.fetchone()
            total = count_row["cnt"] if count_row else 0

            cur.execute(
                f"""
                SELECT id, user_id, account_date, income_total, expense_total,
                       final_cash, bank_cash, notes, created_at, updated_at
                FROM daily_accounts
                WHERE {where_sql}
                ORDER BY account_date DESC
                LIMIT %s OFFSET %s;
                """,
                tuple([*params, limit, offset]),
            )
            rows = cur.fetchall()

    return DailyAccountListResponse(
        items=[_serialize_account_summary(r) for r in rows],
        total=total,
    )


@router.post("", response_model=DailyAccountDetailOut, status_code=status.HTTP_201_CREATED)
def create_or_overwrite_daily_account(
    payload: DailyAccountSave,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> DailyAccountDetailOut:
    with get_db_connection() as conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id
                    FROM daily_accounts
                    WHERE user_id = %s AND account_date = %s;
                    """,
                    (current_user["id"], payload.account_date),
                )
                existing = cur.fetchone()

                if existing and not payload.overwrite:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            f"A daily account already exists for {payload.account_date.isoformat()}. "
                            "Please confirm overwrite or edit the existing record."
                        ),
                    )

            prepared, income_total, expense_total, final_cash, bank_cash = _prepare_entries(
                conn, current_user["id"], payload.entries, payload.bank_cash
            )

            with conn.cursor() as cur:
                if existing:
                    account_id = existing["id"]
                    cur.execute(
                        """
                        UPDATE daily_accounts
                        SET income_total = %s,
                            expense_total = %s,
                            final_cash = %s,
                            bank_cash = %s,
                            notes = %s,
                            updated_at = NOW()
                        WHERE id = %s AND user_id = %s;
                        """,
                        (
                            income_total,
                            expense_total,
                            final_cash,
                            bank_cash,
                            payload.notes,
                            account_id,
                            current_user["id"],
                        ),
                    )
                    action = "OVERWRITTEN"
                else:
                    cur.execute(
                        """
                        INSERT INTO daily_accounts (
                            user_id, account_date, income_total, expense_total,
                            final_cash, bank_cash, notes
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING id;
                        """,
                        (
                            current_user["id"],
                            payload.account_date,
                            income_total,
                            expense_total,
                            final_cash,
                            bank_cash,
                            payload.notes,
                        ),
                    )
                    inserted = cur.fetchone()
                    account_id = inserted["id"]
                    action = "CREATED"

            _replace_entries(conn, account_id, prepared)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO audit_logs (user_id, daily_account_id, account_date, action, description)
                    VALUES (%s, %s, %s, %s, %s);
                    """,
                    (
                        current_user["id"],
                        account_id,
                        payload.account_date,
                        action,
                        (
                            f"{action} daily account for {payload.account_date.isoformat()}: "
                            f"Income={income_total:.2f}, Expense={expense_total:.2f}, "
                            f"Final Cash={final_cash:.2f}"
                        ),
                    ),
                )

            conn.commit()
            detail = _fetch_account_detail(conn, current_user["id"], account_id)
        except HTTPException:
            conn.rollback()
            raise
        except psycopg.errors.UniqueViolation as exc:
            conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A daily account already exists for {payload.account_date.isoformat()}.",
            ) from exc
        except Exception:
            conn.rollback()
            raise

    if not detail:
        raise HTTPException(status_code=500, detail="Failed to retrieve saved daily account.")
    return detail


@router.get("/{account_id}", response_model=DailyAccountDetailOut)
def get_daily_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> DailyAccountDetailOut:
    with get_db_connection() as conn:
        detail = _fetch_account_detail(conn, current_user["id"], account_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Daily account not found.")
    return detail


@router.put("/{account_id}", response_model=DailyAccountDetailOut)
def update_daily_account(
    account_id: int,
    payload: DailyAccountUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> DailyAccountDetailOut:
    with get_db_connection() as conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, account_date, notes
                    FROM daily_accounts
                    WHERE id = %s AND user_id = %s;
                    """,
                    (account_id, current_user["id"]),
                )
                existing = cur.fetchone()
                if not existing:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Daily account not found.",
                    )

                target_date = payload.account_date or existing["account_date"]
                target_notes = (
                    payload.notes if payload.notes is not None else existing["notes"]
                )

                if target_date != existing["account_date"]:
                    cur.execute(
                        """
                        SELECT id FROM daily_accounts
                        WHERE user_id = %s AND account_date = %s AND id <> %s;
                        """,
                        (current_user["id"], target_date, account_id),
                    )
                    if cur.fetchone():
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail=f"Another daily account already exists for {target_date.isoformat()}.",
                        )

            prepared, income_total, expense_total, final_cash, bank_cash = _prepare_entries(
                conn, current_user["id"], payload.entries, payload.bank_cash
            )

            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE daily_accounts
                    SET account_date = %s,
                        income_total = %s,
                        expense_total = %s,
                        final_cash = %s,
                        bank_cash = %s,
                        notes = %s,
                        updated_at = NOW()
                    WHERE id = %s AND user_id = %s;
                    """,
                    (
                        target_date,
                        income_total,
                        expense_total,
                        final_cash,
                        bank_cash,
                        target_notes,
                        account_id,
                        current_user["id"],
                    ),
                )

            _replace_entries(conn, account_id, prepared)

            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO audit_logs (user_id, daily_account_id, account_date, action, description)
                    VALUES (%s, %s, %s, 'UPDATED', %s);
                    """,
                    (
                        current_user["id"],
                        account_id,
                        target_date,
                        (
                            f"UPDATED daily account for {target_date.isoformat()}: "
                            f"Income={income_total:.2f}, Expense={expense_total:.2f}, "
                            f"Final Cash={final_cash:.2f}"
                        ),
                    ),
                )

            conn.commit()
            detail = _fetch_account_detail(conn, current_user["id"], account_id)
        except HTTPException:
            conn.rollback()
            raise
        except Exception:
            conn.rollback()
            raise

    if not detail:
        raise HTTPException(status_code=500, detail="Failed to retrieve updated daily account.")
    return detail


@router.delete("/{account_id}", status_code=status.HTTP_200_OK)
def delete_daily_account(
    account_id: int,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, str]:
    with get_db_connection() as conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, account_date, income_total, expense_total, final_cash
                    FROM daily_accounts
                    WHERE id = %s AND user_id = %s;
                    """,
                    (account_id, current_user["id"]),
                )
                existing = cur.fetchone()
                if not existing:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Daily account not found.",
                    )

                cur.execute(
                    """
                    INSERT INTO audit_logs (user_id, daily_account_id, account_date, action, description)
                    VALUES (%s, NULL, %s, 'DELETED', %s);
                    """,
                    (
                        current_user["id"],
                        existing["account_date"],
                        (
                            f"DELETED daily account for {existing['account_date'].isoformat()} "
                            f"(Income={existing['income_total']}, Expense={existing['expense_total']}, "
                            f"Final Cash={existing['final_cash']})"
                        ),
                    ),
                )
                cur.execute(
                    "DELETE FROM daily_accounts WHERE id = %s AND user_id = %s;",
                    (account_id, current_user["id"]),
                )
            conn.commit()
        except HTTPException:
            conn.rollback()
            raise
        except Exception:
            conn.rollback()
            raise

    return {
        "message": f"Daily account for {existing['account_date'].isoformat()} deleted successfully."
    }
