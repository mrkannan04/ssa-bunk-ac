import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarSearch, Edit3, Eye, FilterX, Search, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/Toast";
import type { DailyAccountSummary } from "../types/accounting";
import { formatDisplayDate, formatINR } from "../utils/format";

export const RecordsPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [records, setRecords] = useState<DailyAccountSummary[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  const [searchDate, setSearchDate] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const [deleteTarget, setDeleteTarget] = useState<DailyAccountSummary | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const fetchRecords = useCallback(
    async (filters: { search_date?: string; start_date?: string; end_date?: string } = {}) => {
      setLoading(true);
      try {
        const res = await api.listDailyAccounts({
          search_date: filters.search_date || undefined,
          start_date: filters.start_date || undefined,
          end_date: filters.end_date || undefined,
          limit: 200,
        });
        setRecords(res.items);
        setTotal(res.total);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Failed to load records", "error");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void fetchRecords();
  }, [fetchRecords]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchRecords({
      search_date: searchDate,
      start_date: startDate,
      end_date: endDate,
    });
  };

  const handleReset = () => {
    setSearchDate("");
    setStartDate("");
    setEndDate("");
    void fetchRecords({});
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteDailyAccount(deleteTarget.id);
      showToast(
        `Deleted account for ${formatDisplayDate(deleteTarget.account_date)}.`,
        "success"
      );
      setDeleteTarget(null);
      await fetchRecords({
        search_date: searchDate,
        start_date: startDate,
        end_date: endDate,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete record", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <CalendarSearch className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Previous Records</h1>
            <p className="text-xs text-slate-500">
              Search by exact date or filter by date range ({total} record{total === 1 ? "" : "s"}{" "}
              found)
            </p>
          </div>
        </div>
        <Link
          to="/daily-account"
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
        >
          + New Daily Account
        </Link>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleFilterSubmit}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
            Exact Date
          </label>
          <input
            type="date"
            value={searchDate}
            onChange={(e) => {
              setSearchDate(e.target.value);
              if (e.target.value) {
                setStartDate("");
                setEndDate("");
              }
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
            From Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (e.target.value) setSearchDate("");
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-slate-600">
            To Date
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              if (e.target.value) setSearchDate("");
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
          >
            <Search className="h-4 w-4" />
            Search
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            title="Clear filters"
          >
            <FilterX className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Records Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <th className="px-5 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Income Total</th>
                <th className="px-4 py-3.5 text-right">Expense Total</th>
                <th className="px-4 py-3.5 text-right">Final Cash</th>
                <th className="px-4 py-3.5 text-right">Bank Cash</th>
                <th className="px-4 py-3.5">Notes</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    Loading records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No accounting records match your search.
                  </td>
                </tr>
              ) : (
                records.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-bold text-slate-900">
                      {formatDisplayDate(acc.account_date)}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right font-semibold text-emerald-700">
                      {formatINR(acc.income_total)}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right font-semibold text-red-600">
                      {formatINR(acc.expense_total)}
                    </td>
                    <td
                      className={`font-mono-num px-4 py-3 text-right font-bold ${
                        acc.final_cash < 0 ? "text-red-600" : "text-emerald-700"
                      }`}
                    >
                      {formatINR(acc.final_cash)}
                    </td>
                    <td
                      className={`font-mono-num px-4 py-3 text-right font-bold ${
                        acc.bank_cash < 0 ? "text-red-600" : "text-blue-700"
                      }`}
                    >
                      {formatINR(acc.bank_cash)}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-500">
                      {acc.notes || "—"}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/report?date=${acc.account_date}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Report
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/daily-account?date=${acc.account_date}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Daily Account"
        description={`Permanently delete the daily account for ${
          deleteTarget ? formatDisplayDate(deleteTarget.account_date) : ""
        }?`}
        confirmLabel="Delete"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
