import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Calendar,
  Check,
  Edit2,
  Eye,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";
import type {
  CalculationType,
  Category,
  CategoryType,
  DailyAccountDetail,
  EntryDraft,
} from "../types/accounting";
import {
  computeDraftAmount,
  computeDraftTotals,
  roundMoneyNumber,
  safeDecimal,
} from "../utils/calculations";
import { formatAmount, formatDisplayDate, formatINR, getTodayIST } from "../utils/format";

function makeLocalId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialDraftsFromCategories(categories: Category[]): {
  income: EntryDraft[];
  expense: EntryDraft[];
} {
  const active = categories.filter((c) => c.is_active);
  const incomeCats = active
    .filter((c) => c.category_type === "income" && c.parent_category_id === null)
    .sort((a, b) => a.display_order - b.display_order);

  const expenseParents = active
    .filter((c) => c.category_type === "expense" && c.parent_category_id === null)
    .sort((a, b) => a.display_order - b.display_order);

  const childrenByParent = new Map<number, Category[]>();
  for (const c of active) {
    if (c.parent_category_id !== null) {
      const list = childrenByParent.get(c.parent_category_id) || [];
      list.push(c);
      childrenByParent.set(c.parent_category_id, list);
    }
  }

  const income: EntryDraft[] = incomeCats.map((c, idx) => ({
    localId: makeLocalId(),
    category_id: c.id,
    category_name: c.name,
    parent_category_id: null,
    parent_name: null,
    calculation_type: c.calculation_type,
    entry_type: "income",
    quantity: "",
    rate: "",
    amount: "",
    display_order: idx + 1,
  }));

  const expense: EntryDraft[] = [];
  let orderCounter = 1;
  for (const parent of expenseParents) {
    const children = (childrenByParent.get(parent.id) || []).sort(
      (a, b) => a.display_order - b.display_order
    );
    if (children.length > 0) {
      for (const child of children) {
        expense.push({
          localId: makeLocalId(),
          category_id: child.id,
          category_name: child.name,
          parent_category_id: parent.id,
          parent_name: parent.name,
          calculation_type: child.calculation_type,
          entry_type: "expense",
          quantity: "",
          rate: "",
          amount: "",
          display_order: orderCounter++,
        });
      }
    } else {
      expense.push({
        localId: makeLocalId(),
        category_id: parent.id,
        category_name: parent.name,
        parent_category_id: null,
        parent_name: null,
        calculation_type: parent.calculation_type,
        entry_type: "expense",
        quantity: "",
        rate: "",
        amount: "",
        display_order: orderCounter++,
      });
    }
  }

  return { income, expense };
}

function buildDraftsFromSavedAccount(account: DailyAccountDetail): {
  income: EntryDraft[];
  expense: EntryDraft[];
} {
  const income: EntryDraft[] = account.entries
    .filter((e) => e.entry_type === "income")
    .sort((a, b) => a.display_order - b.display_order)
    .map((e, idx) => ({
      localId: makeLocalId(),
      category_id: e.category_id,
      category_name: e.category_name_snapshot,
      parent_category_id: e.parent_category_id,
      parent_name: e.parent_name_snapshot,
      calculation_type: e.calculation_type_snapshot,
      entry_type: "income",
      quantity: e.quantity !== null && e.quantity !== undefined ? String(e.quantity) : "",
      rate: e.rate !== null && e.rate !== undefined ? String(e.rate) : "",
      amount: e.amount !== undefined ? String(e.amount) : "",
      display_order: idx + 1,
    }));

  const expense: EntryDraft[] = account.entries
    .filter((e) => e.entry_type === "expense")
    .sort((a, b) => a.display_order - b.display_order)
    .map((e, idx) => ({
      localId: makeLocalId(),
      category_id: e.category_id,
      category_name: e.category_name_snapshot,
      parent_category_id: e.parent_category_id,
      parent_name: e.parent_name_snapshot,
      calculation_type: e.calculation_type_snapshot,
      entry_type: "expense",
      quantity: "",
      rate: "",
      amount: e.amount !== undefined ? String(e.amount) : "",
      display_order: idx + 1,
    }));

  return { income, expense };
}

export const DailyEntryPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const initialDate = searchParams.get("date") || getTodayIST();
  const [accountDate, setAccountDate] = useState<string>(initialDate);
  const [categories, setCategories] = useState<Category[]>([]);
  const [existingAccount, setExistingAccount] = useState<DailyAccountDetail | null>(null);
  const [incomeRows, setIncomeRows] = useState<EntryDraft[]>([]);
  const [expenseRows, setExpenseRows] = useState<EntryDraft[]>([]);
  const [notes, setNotes] = useState<string>("");
  const [bankDeposit, setBankDeposit] = useState<string>("");

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Overwrite / Unsaved confirmation state
  const [overwriteDialogOpen, setOverwriteDialogOpen] = useState<boolean>(false);
  const [pendingDateSwitch, setPendingDateSwitch] = useState<string | null>(null);
  const [deleteRowTarget, setDeleteRowTarget] = useState<{
    type: CategoryType;
    localId: string;
    name: string;
  } | null>(null);

  // Inline Edit Row Modal/State
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>("");
  const [editingCalcType, setEditingCalcType] = useState<CalculationType>("direct_amount");

  // Add Custom Row Modal
  const [addModalOpen, setAddModalOpen] = useState<{
    open: boolean;
    entryType: CategoryType;
    isDigitalPaySub: boolean;
  }>({ open: false, entryType: "income", isDigitalPaySub: false });
  const [newCatName, setNewCatName] = useState("");
  const [newCatCalcType, setNewCatCalcType] = useState<CalculationType>("direct_amount");
  const [saveAsPermanentCategory, setSaveAsPermanentCategory] = useState<boolean>(true);

  const categoriesRef = useRef<Category[]>([]);

  const loadForDate = useCallback(
    async (targetDate: string) => {
      setLoading(true);
      try {
        let cats = categoriesRef.current;
        let acc: DailyAccountDetail | null = null;

        if (cats.length === 0) {
          const bootstrap = await api.getEntryBootstrap(targetDate);
          cats = bootstrap.categories;
          categoriesRef.current = cats;
          setCategories(cats);
          acc = bootstrap.account;
        } else {
          try {
            acc = await api.getAccountByDate(targetDate);
          } catch (err) {
            if (err instanceof ApiError && err.status === 404) {
              acc = null;
            } else {
              throw err;
            }
          }
        }

        if (acc) {
          setExistingAccount(acc);
          const drafts = buildDraftsFromSavedAccount(acc);
          setIncomeRows(drafts.income);
          setExpenseRows(drafts.expense);
          setNotes(acc.notes || "");
          setBankDeposit(acc.bank_cash !== undefined && acc.bank_cash !== null ? String(acc.bank_cash) : "");
          setIsDirty(false);
        } else {
          setExistingAccount(null);
          const drafts = buildInitialDraftsFromCategories(cats);
          setIncomeRows(drafts.income);
          setExpenseRows(drafts.expense);
          setNotes("");
          setBankDeposit("");
          setIsDirty(false);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to load daily account", "error");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadForDate(accountDate);
  }, [accountDate, loadForDate]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleDateChangeRequest = (newDate: string) => {
    if (!newDate || newDate === accountDate) return;
    if (isDirty) {
      setPendingDateSwitch(newDate);
    } else {
      setAccountDate(newDate);
      setSearchParams({ date: newDate });
    }
  };

  const confirmDateSwitch = () => {
    if (!pendingDateSwitch) return;
    const target = pendingDateSwitch;
    setPendingDateSwitch(null);
    setIsDirty(false);
    setAccountDate(target);
    setSearchParams({ date: target });
  };

  const totals = useMemo(
    () => computeDraftTotals(incomeRows, expenseRows),
    [incomeRows, expenseRows]
  );

  const digitalPayParent = useMemo(
    () =>
      categories.find(
        (c) =>
          c.category_type === "expense" &&
          c.parent_category_id === null &&
          c.name.toUpperCase() === "DIGITAL PAY"
      ) || null,
    [categories]
  );

  const updateIncomeField = (
    localId: string,
    field: "quantity" | "rate" | "amount",
    val: string
  ) => {
    setIsDirty(true);
    setIncomeRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, [field]: val } : row))
    );
  };

  const updateExpenseAmount = (localId: string, val: string) => {
    setIsDirty(true);
    setExpenseRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, amount: val } : row))
    );
  };

  const startInlineEdit = (row: EntryDraft) => {
    setEditingRowId(row.localId);
    setEditingName(row.category_name);
    setEditingCalcType(row.calculation_type);
  };

  const applyInlineEdit = (type: CategoryType, localId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      showToast("Category name cannot be empty.", "error");
      return;
    }
    setIsDirty(true);
    const updater = (prev: EntryDraft[]) =>
      prev.map((r) =>
        r.localId === localId
          ? {
              ...r,
              category_name: trimmed,
              calculation_type: editingCalcType,
            }
          : r
      );
    if (type === "income") {
      setIncomeRows(updater);
    } else {
      setExpenseRows(updater);
    }
    setEditingRowId(null);
  };

  const confirmDeleteRow = () => {
    if (!deleteRowTarget) return;
    setIsDirty(true);
    if (deleteRowTarget.type === "income") {
      setIncomeRows((prev) => prev.filter((r) => r.localId !== deleteRowTarget.localId));
    } else {
      setExpenseRows((prev) => prev.filter((r) => r.localId !== deleteRowTarget.localId));
    }
    setDeleteRowTarget(null);
  };

  const handleAddRowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;

    let createdCat: Category | null = null;
    if (saveAsPermanentCategory) {
      try {
        createdCat = await api.createCategory({
          name: trimmed,
          category_type: addModalOpen.entryType,
          calculation_type:
            addModalOpen.entryType === "income" ? newCatCalcType : "direct_amount",
          parent_category_id: addModalOpen.isDigitalPaySub
            ? digitalPayParent?.id ?? null
            : null,
        });
        const nextCats = [...categories, createdCat!];
        categoriesRef.current = nextCats;
        setCategories(nextCats);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not save permanent category",
          "error"
        );
        return;
      }
    }

    const newRow: EntryDraft = {
      localId: makeLocalId(),
      category_id: createdCat ? createdCat.id : null,
      category_name: trimmed,
      parent_category_id: addModalOpen.isDigitalPaySub
        ? digitalPayParent?.id ?? null
        : null,
      parent_name: addModalOpen.isDigitalPaySub ? "DIGITAL PAY" : null,
      calculation_type:
        addModalOpen.entryType === "income" ? newCatCalcType : "direct_amount",
      entry_type: addModalOpen.entryType,
      quantity: "",
      rate: "",
      amount: "",
      display_order:
        addModalOpen.entryType === "income"
          ? incomeRows.length + 1
          : expenseRows.length + 1,
    };

    setIsDirty(true);
    if (addModalOpen.entryType === "income") {
      setIncomeRows((prev) => [...prev, newRow]);
    } else {
      setExpenseRows((prev) => [...prev, newRow]);
    }

    setNewCatName("");
    setNewCatCalcType("direct_amount");
    setAddModalOpen({ open: false, entryType: "income", isDigitalPaySub: false });
    showToast(
      saveAsPermanentCategory
        ? `Added '${trimmed}' and saved for future dates.`
        : `Added '${trimmed}' to this day's sheet.`,
      "success"
    );
  };

  const buildPayloadEntries = () => {
    const inc = incomeRows.map((r, idx) => ({
      category_id: r.category_id,
      category_name: r.category_name,
      parent_category_id: r.parent_category_id,
      parent_name: r.parent_name,
      calculation_type: r.calculation_type,
      entry_type: "income" as const,
      quantity: r.calculation_type === "quantity_rate" ? Number(r.quantity || 0) : null,
      rate: r.calculation_type === "quantity_rate" ? Number(r.rate || 0) : null,
      amount:
        r.calculation_type === "quantity_rate"
          ? computeDraftAmount(r)
          : Number(r.amount || 0),
      display_order: idx + 1,
    }));

    const exp = expenseRows.map((r, idx) => ({
      category_id: r.category_id,
      category_name: r.category_name,
      parent_category_id: r.parent_category_id,
      parent_name: r.parent_name,
      calculation_type: "direct_amount" as const,
      entry_type: "expense" as const,
      quantity: null,
      rate: null,
      amount: Number(r.amount || 0),
      display_order: idx + 1,
    }));

    return [...inc, ...exp];
  };

  const performSave = async (overwrite = false) => {
    if (saving) return;

    // Validate no negative inputs
    for (const r of [...incomeRows, ...expenseRows]) {
      if (
        Number(r.quantity || 0) < 0 ||
        Number(r.rate || 0) < 0 ||
        Number(r.amount || 0) < 0
      ) {
        showToast(`${r.category_name}: Values cannot be negative.`, "error");
        return;
      }
    }

    setSaving(true);
    try {
      const entries = buildPayloadEntries();
      const manualBankDeposit = bankDeposit.trim() === "" ? 0 : Number(bankDeposit);
      let saved: DailyAccountDetail;

      if (existingAccount && !overwrite) {
        saved = await api.updateDailyAccount(existingAccount.id, {
          account_date: accountDate,
          notes,
          bank_cash: manualBankDeposit,
          entries,
        });
      } else {
        saved = await api.saveDailyAccount({
          account_date: accountDate,
          notes,
          overwrite,
          bank_cash: manualBankDeposit,
          entries,
        });
      }

      setExistingAccount(saved);
      const refreshed = buildDraftsFromSavedAccount(saved);
      setIncomeRows(refreshed.income);
      setExpenseRows(refreshed.expense);
      setNotes(saved.notes || "");
      setBankDeposit(String(saved.bank_cash ?? 0));
      setIsDirty(false);
      setOverwriteDialogOpen(false);
      showToast(
        `Daily account saved for ${formatDisplayDate(saved.account_date)}!`,
        "success"
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setOverwriteDialogOpen(true);
      } else {
        showToast(err instanceof Error ? err.message : "Failed to save account", "error");
      }
    } finally {
      setSaving(false);
    }
  };

  // Separate Digital Pay subcategories vs normal expense rows for clean UI grouping
  const nonDigitalExpenses = expenseRows.filter(
    (r) => r.parent_name?.toUpperCase() !== "DIGITAL PAY"
  );
  const digitalPaySubs = expenseRows.filter(
    (r) => r.parent_name?.toUpperCase() === "DIGITAL PAY"
  );

  const isCashNegative = totals.finalCash < 0;
  const bankDepositDiff = useMemo(
    () => roundMoneyNumber(safeDecimal(bankDeposit).minus(totals.finalCash)),
    [bankDeposit, totals.finalCash]
  );

  return (
    <div className="space-y-5">
      {/* Header Bar (scrolls naturally so list items have full screen space on mobile) */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-slate-900">
              {existingAccount ? "Edit Daily Account" : "New Daily Account"}
            </h1>
            {existingAccount ? (
              <span className="rounded-full bg-blue-50 px-3 py-0.5 text-xs font-bold text-blue-700">
                Existing Saved Record
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-xs font-bold text-emerald-700">
                New Entry
              </span>
            )}
            {isDirty && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-0.5 text-xs font-bold text-amber-700">
                <AlertTriangle className="h-3 w-3" /> Unsaved Changes
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Enter MS &amp; HSD quantities/rates and expenses. Totals, Final Cash &amp; Bank Cash
            update automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2">
            <Calendar className="h-4 w-4 text-blue-600" />
            <input
              type="date"
              value={accountDate}
              onChange={(e) => handleDateChangeRequest(e.target.value)}
              className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none"
            />
          </div>

          {existingAccount && (
            <button
              type="button"
              onClick={() => navigate(`/report?date=${accountDate}`)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-4 w-4 text-blue-600" />
              View Report
            </button>
          )}

          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void performSave(false)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : "Save Daily Account"}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
        </div>
      ) : (
        <>
          {/* Two Side-by-Side Lists */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* LEFT SIDE: INCOME / CREDIT */}
            <section className="flex flex-col rounded-2xl border border-emerald-200 bg-white shadow-sm lg:col-span-7">
              <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-5 py-3.5">
                <div>
                  <h2 className="text-base font-extrabold text-emerald-900">
                    1. INCOME / CREDIT LIST
                  </h2>
                  <p className="text-xs text-emerald-700">
                    Quantity × Rate or Direct Amount entries
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewCatName("");
                    setNewCatCalcType("direct_amount");
                    setSaveAsPermanentCategory(true);
                    setAddModalOpen({
                      open: true,
                      entryType: "income",
                      isDigitalPaySub: false,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Income
                </button>
              </div>

              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-600">
                      <th className="px-3 py-2.5 text-center">S.NO</th>
                      <th className="px-3 py-2.5 text-left">LIST</th>
                      <th className="px-3 py-2.5 text-right">QUANTITY</th>
                      <th className="px-3 py-2.5 text-right">RATE</th>
                      <th className="px-3 py-2.5 text-right">AMOUNT</th>
                      <th className="px-3 py-2.5 text-center">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {incomeRows.map((row, idx) => {
                      const computed = computeDraftAmount(row);
                      const isEditing = editingRowId === row.localId;

                      return (
                        <tr key={row.localId} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 text-center font-semibold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-900">
                            {isEditing ? (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  className="w-full rounded-lg border border-blue-400 px-2 py-1 text-xs font-semibold"
                                />
                                <select
                                  value={editingCalcType}
                                  onChange={(e) =>
                                    setEditingCalcType(e.target.value as CalculationType)
                                  }
                                  className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                                >
                                  <option value="quantity_rate">Quantity × Rate</option>
                                  <option value="direct_amount">Direct Amount</option>
                                </select>
                              </div>
                            ) : (
                              <div>
                                <span>{row.category_name}</span>
                                <span className="ml-1.5 text-[10px] font-medium uppercase text-slate-400">
                                  {row.calculation_type === "quantity_rate" ? "Q×R" : "Direct"}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {row.calculation_type === "quantity_rate" ? (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                inputMode="decimal"
                                value={row.quantity}
                                onChange={(e) =>
                                  updateIncomeField(row.localId, "quantity", e.target.value)
                                }
                                placeholder="0.00"
                                className="font-mono-num w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm font-semibold focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                              />
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {row.calculation_type === "quantity_rate" ? (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                inputMode="decimal"
                                value={row.rate}
                                onChange={(e) =>
                                  updateIncomeField(row.localId, "rate", e.target.value)
                                }
                                placeholder="0.00"
                                className="font-mono-num w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm font-semibold focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                              />
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.calculation_type === "quantity_rate" ? (
                              <div className="font-mono-num rounded-lg bg-emerald-50 px-2.5 py-1.5 text-right text-sm font-extrabold text-emerald-800">
                                {formatAmount(computed)}
                              </div>
                            ) : (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                inputMode="decimal"
                                value={row.amount}
                                onChange={(e) =>
                                  updateIncomeField(row.localId, "amount", e.target.value)
                                }
                                placeholder="0.00"
                                className="font-mono-num w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                              />
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center justify-center gap-1">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => applyInlineEdit("income", row.localId)}
                                    className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                                    title="Save row"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRowId(null)}
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                                    title="Cancel"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startInlineEdit(row)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    title="Edit item"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteRowTarget({
                                        type: "income",
                                        localId: row.localId,
                                        name: row.category_name,
                                      })
                                    }
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    title="Remove item"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-emerald-200 bg-emerald-50 px-5 py-3.5">
                <span className="text-sm font-extrabold uppercase tracking-wide text-emerald-900">
                  FIRST LIST TOTAL
                </span>
                <span className="font-mono-num text-xl font-extrabold text-emerald-700">
                  {formatINR(totals.incomeTotal)}
                </span>
              </div>
            </section>

            {/* RIGHT SIDE: EXPENSE / PAYMENT */}
            <section className="flex flex-col rounded-2xl border border-red-200 bg-white shadow-sm lg:col-span-5">
              <div className="flex items-center justify-between border-b border-red-100 bg-red-50/70 px-5 py-3.5">
                <div>
                  <h2 className="text-base font-extrabold text-red-900">
                    2. EXPENSE / PAYMENT LIST
                  </h2>
                  <p className="text-xs text-red-700">
                    Expenses &amp; Digital Pay accounts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewCatName("");
                    setNewCatCalcType("direct_amount");
                    setSaveAsPermanentCategory(true);
                    setAddModalOpen({
                      open: true,
                      entryType: "expense",
                      isDigitalPaySub: false,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Expense
                </button>
              </div>

              <div className="flex-1 divide-y divide-slate-100">
                {nonDigitalExpenses.map((row, idx) => {
                  const isEditing = editingRowId === row.localId;
                  return (
                    <div
                      key={row.localId}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50/70"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="w-6 text-center text-xs font-bold text-slate-400">
                          {idx + 1}
                        </span>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="w-full rounded-lg border border-blue-400 px-2 py-1 text-sm font-semibold"
                          />
                        ) : (
                          <span className="truncate text-sm font-bold text-slate-900">
                            {row.category_name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(e) => updateExpenseAmount(row.localId, e.target.value)}
                          placeholder="0.00"
                          className="font-mono-num w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right text-sm font-bold text-slate-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
                        />

                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => applyInlineEdit("expense", row.localId)}
                              className="rounded-lg bg-emerald-600 p-1.5 text-white"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRowId(null)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startInlineEdit(row)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Edit item"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteRowTarget({
                                  type: "expense",
                                  localId: row.localId,
                                  name: row.category_name,
                                })
                              }
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* DIGITAL PAY GROUPED SECTION */}
                <div className="bg-slate-50/80 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-extrabold text-slate-900">
                        DIGITAL PAY (Auto-Summed)
                      </span>
                      <p className="text-xs text-slate-500">
                        Enter each PhonePe / machine amount below (no double-counting)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num rounded-lg bg-red-100 px-3 py-1 text-sm font-extrabold text-red-800">
                        {formatAmount(totals.digitalPayTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNewCatName("");
                          setNewCatCalcType("direct_amount");
                          setSaveAsPermanentCategory(true);
                          setAddModalOpen({
                            open: true,
                            entryType: "expense",
                            isDigitalPaySub: true,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        <Plus className="h-3 w-3" />
                        Account
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {digitalPaySubs.length === 0 ? (
                      <p className="text-xs italic text-slate-400">
                        No Digital Pay accounts added. Click + Account above to add PhonePe /
                        ISS Machine.
                      </p>
                    ) : (
                      digitalPaySubs.map((sub) => {
                        const isEditing = editingRowId === sub.localId;
                        return (
                          <div
                            key={sub.localId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                className="flex-1 rounded-lg border border-blue-400 px-2 py-1 text-xs font-semibold"
                              />
                            ) : (
                              <span className="truncate text-xs font-bold text-slate-700">
                                • {sub.category_name}
                              </span>
                            )}

                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                inputMode="decimal"
                                value={sub.amount}
                                onChange={(e) =>
                                  updateExpenseAmount(sub.localId, e.target.value)
                                }
                                placeholder="0.00"
                                className="font-mono-num w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                              />
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => applyInlineEdit("expense", sub.localId)}
                                    className="rounded-lg bg-emerald-600 p-1 text-white"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRowId(null)}
                                    className="rounded-lg border border-slate-200 p-1 text-slate-500"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startInlineEdit(sub)}
                                    className="rounded p-1 text-slate-400 hover:text-slate-700"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteRowTarget({
                                        type: "expense",
                                        localId: sub.localId,
                                        name: sub.category_name,
                                      })
                                    }
                                    className="rounded p-1 text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-red-200 bg-red-50 px-5 py-3.5">
                <span className="text-sm font-extrabold uppercase tracking-wide text-red-900">
                  SECOND LIST TOTAL
                </span>
                <span className="font-mono-num text-xl font-extrabold text-red-700">
                  {formatINR(totals.expenseTotal)}
                </span>
              </div>
            </section>
          </div>

          {/* FINAL CASH & BANK CASH CALCULATION + NOTES */}
          <div className="grid grid-cols-1 gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                Daily Notes / Shift Remarks (Optional)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => {
                  setIsDirty(true);
                  setNotes(e.target.value);
                }}
                placeholder="Optional shift details, deposit reference, or remarks..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <div
                className={`flex flex-col justify-between rounded-2xl border-2 p-4 ${
                  isCashNegative
                    ? "border-red-300 bg-red-50"
                    : "border-emerald-300 bg-emerald-50"
                }`}
              >
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  FINAL CASH BALANCE (FIRST − SECOND)
                </div>
                <div
                  className={`font-mono-num mt-2 text-2xl font-extrabold sm:text-3xl ${
                    isCashNegative ? "text-red-700" : "text-emerald-800"
                  }`}
                >
                  {formatINR(totals.finalCash)}
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600">
                  {formatINR(totals.incomeTotal)} − {formatINR(totals.expenseTotal)}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border-2 border-blue-400 bg-blue-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                    BANK DEPOSIT (MANUAL ENTRY)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDirty(true);
                      setBankDeposit(totals.finalCash.toFixed(2));
                    }}
                    className="rounded-lg border border-blue-300 bg-white px-2 py-0.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                    title="Copy Final Cash Balance into Bank Deposit"
                  >
                    = Final Cash
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <span className="text-lg font-extrabold text-blue-900">₹</span>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={bankDeposit}
                    onChange={(e) => {
                      setIsDirty(true);
                      setBankDeposit(e.target.value);
                    }}
                    placeholder="0.00"
                    className="font-mono-num w-full rounded-xl border border-blue-300 bg-white px-3 py-2 text-right text-xl font-extrabold text-blue-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:text-2xl"
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-blue-200 pt-2 text-xs">
                  <span className="font-bold text-slate-700">
                    Diff (Bank Deposit − Final Cash):
                  </span>
                  <span
                    className={`font-mono-num text-sm font-extrabold ${
                      bankDepositDiff > 0
                        ? "text-emerald-700"
                        : bankDepositDiff < 0
                        ? "text-red-600"
                        : "text-blue-700"
                    }`}
                  >
                    {bankDepositDiff > 0
                      ? `+${formatINR(bankDepositDiff)}`
                      : bankDepositDiff === 0
                      ? `${formatINR(0)} (Matched)`
                      : formatINR(bankDepositDiff)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Save Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {existingAccount && (
              <button
                type="button"
                onClick={() => navigate(`/report?date=${accountDate}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-4 w-4 text-blue-600" />
                View Report
              </button>
            )}
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void performSave(false)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50 sm:w-auto"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? "Saving..." : "Save Daily Account"}</span>
            </button>
          </div>
        </>
      )}

      {/* Add Category / Row Modal */}
      {addModalOpen.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={(e) => void handleAddRowSubmit(e)}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {addModalOpen.isDigitalPaySub
                  ? "Add Digital Pay Account"
                  : addModalOpen.entryType === "income"
                  ? "Add Income Category"
                  : "Add Expense Category"}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setAddModalOpen({ open: false, entryType: "income", isDigitalPaySub: false })
                }
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                  Account / Category Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder={
                    addModalOpen.isDigitalPaySub
                      ? "e.g. Paytm QR, PhonePe 4"
                      : addModalOpen.entryType === "income"
                      ? "e.g. OTHER CREDIT"
                      : "e.g. SALARY, ADVANCE"
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              {addModalOpen.entryType === "income" && (
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
                    Calculation Type
                  </label>
                  <select
                    value={newCatCalcType}
                    onChange={(e) => setNewCatCalcType(e.target.value as CalculationType)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="direct_amount">Direct Amount</option>
                    <option value="quantity_rate">Quantity × Rate</option>
                  </select>
                </div>
              )}

              <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={saveAsPermanentCategory}
                  onChange={(e) => setSaveAsPermanentCategory(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Save this category for future accounting dates</span>
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() =>
                  setAddModalOpen({ open: false, entryType: "income", isDigitalPaySub: false })
                }
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
              >
                Add Row
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={overwriteDialogOpen}
        title="Overwrite Existing Account?"
        description={`A saved daily account already exists for ${formatDisplayDate(
          accountDate
        )}. Do you want to overwrite it with your current entries?`}
        confirmLabel="Yes, Overwrite"
        loading={saving}
        onConfirm={() => void performSave(true)}
        onCancel={() => setOverwriteDialogOpen(false)}
      />

      <ConfirmDialog
        open={pendingDateSwitch !== null}
        title="Unsaved Changes"
        description="You have unsaved changes on this date. Switching dates now will discard them."
        confirmLabel="Discard & Switch Date"
        variant="danger"
        onConfirm={confirmDateSwitch}
        onCancel={() => setPendingDateSwitch(null)}
      />

      <ConfirmDialog
        open={deleteRowTarget !== null}
        title="Remove Row"
        description={`Remove "${deleteRowTarget?.name}" from this daily sheet? You can always add it back or manage permanent categories in Category Management.`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={confirmDeleteRow}
        onCancel={() => setDeleteRowTarget(null)}
      />
    </div>
  );
};
