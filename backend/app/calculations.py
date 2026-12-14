"""Decimal-safe financial calculations for SSA BUNK ACCOUNTS."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable, Optional, Tuple


TWO_PLACES = Decimal("0.01")
FOUR_PLACES = Decimal("0.0001")


def round_money(value: Decimal) -> Decimal:
    """Round a monetary Decimal value to 2 decimal places using standard half-up rounding."""
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def round_qty_rate(value: Decimal) -> Decimal:
    """Normalize quantity or rate to 4 decimal places."""
    return value.quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)


def compute_entry_values(
    calculation_type: str,
    quantity: Optional[Decimal],
    rate: Optional[Decimal],
    amount: Optional[Decimal],
) -> Tuple[Optional[Decimal], Optional[Decimal], Decimal]:
    """Compute canonical (quantity, rate, amount) on the server.

    Never trusts precomputed totals sent by the client.
    """
    if calculation_type == "quantity_rate":
        qty = quantity if quantity is not None else Decimal("0")
        rt = rate if rate is not None else Decimal("0")
        if qty < Decimal("0") or rt < Decimal("0"):
            raise ValueError("Quantity and rate must be non-negative.")
        qty_norm = round_qty_rate(qty)
        rate_norm = round_qty_rate(rt)
        computed_amount = round_money(qty * rt)
        return qty_norm, rate_norm, computed_amount

    amt = amount if amount is not None else Decimal("0")
    if amt < Decimal("0"):
        raise ValueError("Entry amount must be non-negative.")
    return None, None, round_money(amt)


@dataclass(frozen=True)
class CalculatedTotals:
    income_total: Decimal
    expense_total: Decimal
    final_cash: Decimal
    bank_cash: Decimal


def recalculate_account_totals(
    entries: Iterable[Tuple[str, Decimal]],
    manual_bank_cash: Optional[Decimal] = None,
) -> CalculatedTotals:
    """Compute server-authoritative totals from (entry_type, amount) pairs."""
    income_total = Decimal("0.00")
    expense_total = Decimal("0.00")

    for entry_type, amt in entries:
        if entry_type == "income":
            income_total += amt
        elif entry_type == "expense":
            expense_total += amt
        else:
            raise ValueError(f"Unsupported entry_type: {entry_type}")

    income_total = round_money(income_total)
    expense_total = round_money(expense_total)
    final_cash = round_money(income_total - expense_total)
    bank_cash = round_money(manual_bank_cash) if manual_bank_cash is not None else final_cash

    return CalculatedTotals(
        income_total=income_total,
        expense_total=expense_total,
        final_cash=final_cash,
        bank_cash=bank_cash,
    )
