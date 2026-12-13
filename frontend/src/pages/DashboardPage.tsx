import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  Image as ImageIcon,
  Landmark,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ReportSheet } from "../components/ReportSheet";
import { ShareModal } from "../components/ShareModal";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { DailyAccountDetail, DashboardOverview } from "../types/accounting";
import { formatDisplayDate, formatINR, formatLongDateIST, getTodayIST } from "../utils/format";

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIST());
  const [selectedAccount, setSelectedAccount] = useState<DailyAccountDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingDate, setLoadingDate] = useState<boolean>(false);
  const [searchDate, setSearchDate] = useState<string>("");
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; date: string } | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const hiddenReportRef = useRef<HTMLDivElement>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getDashboardSummary();
      setOverview(data);
      const initialAcc = data.today_account || data.latest_account;
      setSelectedAccount(initialAcc);
      if (initialAcc) {
        setSelectedDate(initialAcc.account_date);
      } else {
        setSelectedDate(data.today_ist || getTodayIST());
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load dashboard", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSelectDate = async (newDate: string) => {
    setSelectedDate(newDate);
    if (!newDate) return;
    setLoadingDate(true);
    try {
      const acc = await api.getAccountByDate(newDate);
      setSelectedAccount(acc);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setSelectedAccount(null);
      } else {
        showToast(err instanceof Error ? err.message : "Failed to load date", "error");
      }
    } finally {
      setLoadingDate(false);
    }
  };

  const handleSearchByDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchDate) return;
    await handleSelectDate(searchDate);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteDailyAccount(deleteTarget.id);
      showToast(`Deleted account for ${formatDisplayDate(deleteTarget.date)}.`, "success");
      setDeleteTarget(null);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete record", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!selectedAccount) return;
    try {
      const { downloadPdf } = await import("../utils/exportPdf");
      downloadPdf(selectedAccount, user?.bunk_name);
      showToast("PDF downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "PDF export failed", "error");
    }
  };

  const handleExportExcel = async () => {
    if (!selectedAccount) return;
    try {
      const { downloadExcel } = await import("../utils/exportExcel");
      await downloadExcel(selectedAccount, user?.bunk_name);
      showToast("Excel (.xlsx) downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Excel export failed", "error");
    }
  };

  const handleExportImage = async () => {
    if (!selectedAccount || !hiddenReportRef.current) return;
    try {
      const { downloadReportImage } = await import("../utils/exportImage");
      await downloadReportImage(hiddenReportRef.current, selectedAccount.account_date);
      showToast("PNG image downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Image export failed", "error");
    }
  };

  const todayIST = overview?.today_ist || getTodayIST();
  const incomeTotal = selectedAccount ? selectedAccount.income_total : 0;
  const expenseTotal = selectedAccount ? selectedAccount.expense_total : 0;
  const finalCash = selectedAccount ? selectedAccount.final_cash : 0;
  const bankCash = selectedAccount ? selectedAccount.bank_cash : 0;
  const isCashNegative = finalCash < 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {user?.bunk_name || "SSA BUNK ACCOUNTS"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-blue-600" />
              Current Date (IST):{" "}
              <strong className="text-slate-900">{formatLongDateIST(todayIST)}</strong>
            </span>
            <span>
              Selected Date:{" "}
              <strong className="text-blue-700">{formatDisplayDate(selectedDate)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
            <span className="text-xs font-bold uppercase text-slate-500">Date:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => void handleSelectDate(e.target.value)}
              className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none"
            />
          </div>

          <Link
            to={`/daily-account?date=${selectedDate}`}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>{selectedAccount ? "Edit Daily Account" : "Create Daily Account"}</span>
          </Link>
        </div>
      </div>

      {/* Three Summary Cards */}
      {loading || loadingDate ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* INCOME TOTAL */}
          <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Income Total
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <ArrowUpRight className="h-5 w-5" />
              </span>
            </div>
            <div className="font-mono-num mt-3 text-3xl font-extrabold text-emerald-700">
              {formatINR(incomeTotal)}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {selectedAccount
                ? `First list total for ${formatDisplayDate(selectedAccount.account_date)}`
                : `No record saved yet for ${formatDisplayDate(selectedDate)}`}
            </p>
          </div>

          {/* EXPENSE TOTAL */}
          <div className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-red-700">
                Expense Total
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <ArrowDownRight className="h-5 w-5" />
              </span>
            </div>
            <div className="font-mono-num mt-3 text-3xl font-extrabold text-red-600">
              {formatINR(expenseTotal)}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {selectedAccount
                ? `Second list total for ${formatDisplayDate(selectedAccount.account_date)}`
                : "Enter daily expenses to calculate total"}
            </p>
          </div>

          {/* FINAL CASH / BANK CASH */}
          <div
            className={`rounded-2xl border-2 bg-white p-5 shadow-sm ${
              isCashNegative ? "border-red-300" : "border-blue-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  isCashNegative ? "text-red-700" : "text-blue-700"
                }`}
              >
                Final Cash / Bank Cash
              </span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                  isCashNegative ? "bg-red-50 text-red-600" : "bg-blue-50 text-blue-600"
                }`}
              >
                <Landmark className="h-5 w-5" />
              </span>
            </div>
            <div
              className={`font-mono-num mt-3 text-3xl font-extrabold ${
                isCashNegative ? "text-red-600" : "text-emerald-700"
              }`}
            >
              {formatINR(finalCash)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">
                Bank Cash:{" "}
                <strong className={isCashNegative ? "text-red-700" : "text-blue-700"}>
                  {formatINR(bankCash)}
                </strong>
              </span>
              {selectedAccount && (
                <Link
                  to={`/report?date=${selectedAccount.account_date}`}
                  className="font-bold text-blue-600 hover:underline"
                >
                  Open Report →
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Export & Share + Search by Date */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Export &amp; Share ({formatDisplayDate(selectedDate)})
              </h2>
              <p className="text-xs text-slate-500">
                {selectedAccount
                  ? "Download PDF, PNG image, Excel sheet or share via WhatsApp"
                  : "Save a daily account for this date to enable export & sharing"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!selectedAccount}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-red-600" />
                PDF
              </button>
              <button
                type="button"
                disabled={!selectedAccount}
                onClick={() => void handleExportImage()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ImageIcon className="h-3.5 w-3.5 text-blue-600" />
                Image
              </button>
              <button
                type="button"
                disabled={!selectedAccount}
                onClick={() => void handleExportExcel()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Excel
              </button>
              <button
                type="button"
                disabled={!selectedAccount}
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            </div>
          </div>

          {!selectedAccount && !loading && (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 sm:flex-row sm:items-center">
              <span className="text-sm text-slate-600">
                No account recorded for{" "}
                <strong className="text-slate-900">{formatDisplayDate(selectedDate)}</strong>.
              </span>
              <button
                type="button"
                onClick={() => navigate(`/daily-account?date=${selectedDate}`)}
                className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                Create Account for {formatDisplayDate(selectedDate)}
              </button>
            </div>
          )}
        </div>

        {/* Search by Date + Monthly Stats */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">Search by Date</h2>
          <form onSubmit={handleSearchByDate} className="mt-3 flex gap-2">
            <input
              type="date"
              value={searchDate}
              onChange={(e) => setSearchDate(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!searchDate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              Find
            </button>
          </form>
          {overview && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span>
                Total Saved Days: <strong className="text-slate-900">{overview.total_records}</strong>
              </span>
              <span>
                This Month Net:{" "}
                <strong
                  className={
                    overview.month_net_cash < 0 ? "text-red-600" : "text-emerald-700"
                  }
                >
                  {formatINR(overview.month_net_cash)}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Recent Accounting Records */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Recent Accounting Records</h2>
            <p className="text-xs text-slate-500">Latest daily bunk accounts saved in PostgreSQL</p>
          </div>
          <Link
            to="/records"
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            View All Records →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-600">
                <th className="px-5 py-3">Date</th>
                <th className="px-4 py-3 text-right">Income Total</th>
                <th className="px-4 py-3 text-right">Expense Total</th>
                <th className="px-4 py-3 text-right">Final Cash</th>
                <th className="px-4 py-3 text-right">Bank Cash</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!overview || overview.recent_accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No daily accounts recorded yet. Click{" "}
                    <Link to="/daily-account" className="font-bold text-blue-600 hover:underline">
                      Create Daily Account
                    </Link>{" "}
                    to add your first entry.
                  </td>
                </tr>
              ) : (
                overview.recent_accounts.map((acc) => (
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
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/report?date=${acc.account_date}`)}
                          title="View Report"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/daily-account?date=${acc.account_date}`)}
                          title="Edit"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ id: acc.id, date: acc.account_date })
                          }
                          title="Delete"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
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

      {/* Off-screen ReportSheet for Dashboard PNG Image Export / Share */}
      {selectedAccount && (
        <div
          aria-hidden="true"
          style={{ position: "fixed", left: "-9999px", top: 0, width: "1024px", zIndex: -1 }}
        >
          <ReportSheet
            ref={hiddenReportRef}
            account={selectedAccount}
            bunkName={user?.bunk_name}
            exportMode
          />
        </div>
      )}

      <ShareModal
        open={shareOpen}
        account={selectedAccount}
        bunkName={user?.bunk_name}
        getReportElement={() => hiddenReportRef.current}
        onClose={() => setShareOpen(false)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Daily Account"
        description={`Are you sure you want to permanently delete the saved account for ${
          deleteTarget ? formatDisplayDate(deleteTarget.date) : ""
        }? This action cannot be undone.`}
        confirmLabel="Delete Account"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
