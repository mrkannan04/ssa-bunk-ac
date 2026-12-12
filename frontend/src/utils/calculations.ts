import Decimal from "decimal.js";
import type { DailyEntry, EntryDraft } from "../types/accounting";

Decimal.set({ rounding: Decimal.ROUND_HALF_UP });

export function safeDecimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }
  const str = String(value).trim();
  if (!str || str === "-" || str === ".") return new Decimal(0);
  try {
    return new Decimal(str);
  } catch {
    return new Decimal(0);
  }
}

export function roundMoneyNumber(val: Decimal): number {
  return val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function computeDraftAmount(draft: EntryDraft): number {
  if (draft.calculation_type === "quantity_rate") {
    const q = safeDecimal(draft.quantity);
    const r = safeDecimal(draft.rate);
    if (q.isNegative() || r.isNegative()) return 0;
    return roundMoneyNumber(q.mul(r));
  }
  const a = safeDecimal(draft.amount);
  if (a.isNegative()) return 0;
  return roundMoneyNumber(a);
}

export interface ComputedTotals {
  incomeTotal: number;
  expenseTotal: number;
  finalCash: number;
  bankCash: number;
  digitalPayTotal: number;
}

export function computeDraftTotals(
  incomeDrafts: EntryDraft[],
  expenseDrafts: EntryDraft[]
): ComputedTotals {
  let incomeSum = new Decimal(0);
  for (const row of incomeDrafts) {
    incomeSum = incomeSum.plus(new Decimal(computeDraftAmount(row)));
  }

  let expenseSum = new Decimal(0);
  let digitalPaySum = new Decimal(0);
  for (const row of expenseDrafts) {
    const amt = new Decimal(computeDraftAmount(row));
    expenseSum = expenseSum.plus(amt);
    if (row.parent_name?.toUpperCase() === "DIGITAL PAY") {
      digitalPaySum = digitalPaySum.plus(amt);
    }
  }

  const incomeTotal = roundMoneyNumber(incomeSum);
  const expenseTotal = roundMoneyNumber(expenseSum);
  const finalCash = roundMoneyNumber(incomeSum.minus(expenseSum));
  return {
    incomeTotal,
    expenseTotal,
    finalCash,
    bankCash: finalCash,
    digitalPayTotal: roundMoneyNumber(digitalPaySum),
  };
}

export interface ReportExpenseRow {
  sno: number;
  name: string;
  amount: number;
  subcategories: Array<{ name: string; amount: number }>;
}

/**
 * Group expense entries so DIGITAL PAY (and any parent category) displays its
 * aggregated total row alongside its breakdown subcategories, without double counting.
 */
export function buildReportRows(entries: DailyEntry[]) {
  const incomeRows = entries
    .filter((e) => e.entry_type === "income")
    .sort((a, b) => a.display_order - b.display_order);

  const expenseEntries = entries
    .filter((e) => e.entry_type === "expense")
    .sort((a, b) => a.display_order - b.display_order);

  const groupedOrder: Array<{
    key: string;
    name: string;
    amount: Decimal;
    subcategories: Array<{ name: string; amount: number }>;
  }> = [];

  const groupIndex = new Map<string, number>();

  for (const item of expenseEntries) {
    if (item.parent_name_snapshot) {
      const key = `PARENT:${item.parent_name_snapshot.toUpperCase()}`;
      let idx = groupIndex.get(key);
      if (idx === undefined) {
        idx = groupedOrder.length;
        groupIndex.set(key, idx);
        groupedOrder.push({
          key,
          name: item.parent_name_snapshot,
          amount: new Decimal(0),
          subcategories: [],
        });
      }
      const amtDec = new Decimal(item.amount || 0);
      groupedOrder[idx].amount = groupedOrder[idx].amount.plus(amtDec);
      groupedOrder[idx].subcategories.push({
        name: item.category_name_snapshot,
        amount: roundMoneyNumber(amtDec),
      });
    } else {
      const key = `LEAF:${item.id ?? item.category_name_snapshot}:${groupedOrder.length}`;
      groupedOrder.push({
        key,
        name: item.category_name_snapshot,
        amount: new Decimal(item.amount || 0),
        subcategories: [],
      });
    }
  }

  const expenseRows: ReportExpenseRow[] = groupedOrder.map((g, idx) => ({
    sno: idx + 1,
    name: g.name,
    amount: roundMoneyNumber(g.amount),
    subcategories: g.subcategories,
  }));

  return { incomeRows, expenseRows };
}
