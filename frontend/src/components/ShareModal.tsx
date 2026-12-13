import React, { useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, MessageCircle, X } from "lucide-react";
import type { DailyAccountDetail } from "../types/accounting";
import { buildWhatsAppSummaryMessage, shareFileToWhatsApp } from "../utils/shareWhatsApp";
import { useToast } from "./Toast";

interface ShareModalProps {
  open: boolean;
  account: DailyAccountDetail | null;
  bunkName?: string;
  getReportElement: () => HTMLElement | null;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  open,
  account,
  bunkName = "SSA BUNK ACCOUNTS",
  getReportElement,
  onClose,
}) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState<"pdf" | "image" | "excel" | null>(null);

  if (!open || !account) return null;

  const summaryMessage = buildWhatsAppSummaryMessage(account, bunkName);

  const handleShare = async (kind: "pdf" | "image" | "excel") => {
    setBusy(kind);
    try {
      let blob: Blob;
      let filename: string;

      if (kind === "pdf") {
        const { createPdfBlob } = await import("../utils/exportPdf");
        blob = createPdfBlob(account, bunkName);
        filename = `SSA-BUNK-ACCOUNTS-${account.account_date}.pdf`;
      } else if (kind === "excel") {
        const { createExcelBlob } = await import("../utils/exportExcel");
        blob = await createExcelBlob(account, bunkName);
        filename = `SSA-BUNK-ACCOUNTS-${account.account_date}.xlsx`;
      } else {
        const el = getReportElement();
        if (!el) {
          throw new Error("Report view is not ready for image export. Please open the Report view first.");
        }
        const { createReportImageBlob } = await import("../utils/exportImage");
        blob = await createReportImageBlob(el);
        filename = `SSA-BUNK-ACCOUNTS-${account.account_date}.png`;
      }

      const result = await shareFileToWhatsApp(blob, filename, account, bunkName);
      showToast(result.message, "success");
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Share failed";
      // User cancelling native share sheet throws AbortError
      if (err instanceof Error && err.name === "AbortError") {
        showToast("Share cancelled.", "info");
      } else {
        showToast(msg, "error");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Share Daily Account</h3>
              <p className="text-xs text-slate-500">
                Choose format to share via WhatsApp or device share menu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => handleShare("pdf")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
          >
            <FileText className="h-7 w-7 text-red-600" />
            <span className="text-sm font-bold text-slate-900">
              {busy === "pdf" ? "Preparing..." : "Share PDF"}
            </span>
            <span className="text-xs text-slate-500">A4 Printable Report</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => handleShare("image")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
          >
            <ImageIcon className="h-7 w-7 text-blue-600" />
            <span className="text-sm font-bold text-slate-900">
              {busy === "image" ? "Rendering..." : "Share Image"}
            </span>
            <span className="text-xs text-slate-500">High-res PNG</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => handleShare("excel")}
            className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-7 w-7 text-emerald-600" />
            <span className="text-sm font-bold text-slate-900">
              {busy === "excel" ? "Building..." : "Share Excel"}
            </span>
            <span className="text-xs text-slate-500">.xlsx Spreadsheet</span>
          </button>
        </div>

        <div className="mt-5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Prepared WhatsApp Message
          </div>
          <pre className="mt-1.5 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">
            {summaryMessage}
          </pre>
          <p className="mt-2 text-xs text-slate-500">
            Note: On mobile devices with Web Share support, WhatsApp opens with the file attached.
            On desktop browsers, the file downloads automatically and WhatsApp opens with this
            message so you can attach the file and confirm sending.
          </p>
        </div>
      </div>
    </div>
  );
};
