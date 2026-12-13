import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Calendar,
  Download,
  Edit3,
  FileSpreadsheet,
  Image as ImageIcon,
  Printer,
  Share2,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { ReportSheet } from "../components/ReportSheet";
import { ShareModal } from "../components/ShareModal";
import { useToast } from "../components/Toast";
import { useAuth } from "../context/AuthContext";
import type { DailyAccountDetail } from "../types/accounting";
import { formatDisplayDate, getTodayIST } from "../utils/format";

export const ReportPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState<string>(
    searchParams.get("date") || getTodayIST()
  );
  const [account, setAccount] = useState<DailyAccountDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingImage, setExportingImage] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [shareOpen, setShareOpen] = useState<boolean>(false);

  const reportRef = useRef<HTMLDivElement>(null);
  const exportReportRef = useRef<HTMLDivElement>(null);

  const loadReport = useCallback(
    async (dateStr: string) => {
      setLoading(true);
      try {
        const data = await api.getAccountByDate(dateStr);
        setAccount(data);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setAccount(null);
        } else {
          showToast(err instanceof Error ? err.message : "Failed to load report", "error");
        }
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadReport(selectedDate);
  }, [selectedDate, loadReport]);

  const handleDateChange = (newDate: string) => {
    if (!newDate) return;
    setSelectedDate(newDate);
    setSearchParams({ date: newDate });
  };

  const handleDownloadPdf = async () => {
    if (!account) return;
    try {
      const { downloadPdf } = await import("../utils/exportPdf");
      downloadPdf(account, user?.bunk_name);
      showToast("PDF report downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to generate PDF", "error");
    }
  };

  const handleDownloadImage = async () => {
    const targetEl = exportReportRef.current || reportRef.current;
    if (!account || !targetEl) return;
    setExportingImage(true);
    try {
      const { downloadReportImage } = await import("../utils/exportImage");
      await downloadReportImage(targetEl, account.account_date);
      showToast("High-resolution PNG image downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to generate image", "error");
    } finally {
      setExportingImage(false);
    }
  };

  const handleDownloadExcel = async () => {
    if (!account) return;
    setExportingExcel(true);
    try {
      const { downloadExcel } = await import("../utils/exportExcel");
      await downloadExcel(account, user?.bunk_name);
      showToast("Excel (.xlsx) file downloaded.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to generate Excel", "error");
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Daily Account Report</h1>
          <p className="text-xs text-slate-500">
            Printable statement &amp; PDF, PNG Image, Excel, and WhatsApp exports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2">
            <Calendar className="h-4 w-4 text-blue-600" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="bg-transparent text-sm font-bold text-slate-900 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={!account}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            DOWNLOAD PDF
          </button>

          <button
            type="button"
            disabled={!account || exportingImage}
            onClick={() => void handleDownloadImage()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-40"
          >
            <ImageIcon className="h-4 w-4" />
            {exportingImage ? "EXPORTING..." : "SHARE AS IMAGE"}
          </button>

          <button
            type="button"
            disabled={!account || exportingExcel}
            onClick={() => void handleDownloadExcel()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {exportingExcel ? "EXPORTING..." : "DOWNLOAD EXCEL"}
          </button>

          <button
            type="button"
            disabled={!account}
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <Share2 className="h-4 w-4" />
            SHARE
          </button>

          <button
            type="button"
            disabled={!account}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>

          <button
            type="button"
            onClick={() => navigate(`/daily-account?date=${selectedDate}`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Edit3 className="h-4 w-4" />
            {account ? "Edit" : "Create"}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : account ? (
        <ReportSheet ref={reportRef} account={account} bunkName={user?.bunk_name} />
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-base font-bold text-slate-800">
            No Daily Account Saved for {formatDisplayDate(selectedDate)}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Select another date above or create a new daily account for this date.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/daily-account?date=${selectedDate}`)}
            className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            Create Daily Account for {formatDisplayDate(selectedDate)}
          </button>
        </div>
      )}

      {/* Off-screen fixed-width 1024px ReportSheet so mobile PNG exports capture the full table */}
      {account && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: "-9999px",
            top: 0,
            width: "1024px",
            zIndex: -1,
            pointerEvents: "none",
          }}
        >
          <ReportSheet
            ref={exportReportRef}
            account={account}
            bunkName={user?.bunk_name}
            exportMode
          />
        </div>
      )}

      <ShareModal
        open={shareOpen}
        account={account}
        bunkName={user?.bunk_name}
        getReportElement={() => exportReportRef.current || reportRef.current}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
};
