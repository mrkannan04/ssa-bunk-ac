import type { DailyAccountDetail } from "../types/accounting";
import { roundMoneyNumber, safeDecimal } from "./calculations";
import { formatAmount, formatDisplayDate } from "./format";

export function buildWhatsAppSummaryMessage(
  account: DailyAccountDetail,
  bunkName = "SSA BUNK ACCOUNTS"
): string {
  const dateLabel = formatDisplayDate(account.account_date);
  const diff = roundMoneyNumber(safeDecimal(account.bank_cash).minus(account.final_cash));
  const diffText =
    diff > 0
      ? `+₹${formatAmount(diff)}`
      : diff < 0
      ? `-₹${formatAmount(Math.abs(diff))}`
      : "₹0.00 (Matched)";
  return [
    bunkName || "SSA BUNK ACCOUNTS",
    "",
    `Date: ${dateLabel}`,
    `Income Total: ₹${formatAmount(account.income_total)}`,
    `Expense Total: ₹${formatAmount(account.expense_total)}`,
    `Final Cash: ₹${formatAmount(account.final_cash)}`,
    `Bank Deposit: ₹${formatAmount(account.bank_cash)}`,
    `Difference: ${diffText}`,
    "",
    "Daily account report attached.",
  ].join("\n");
}

export interface ShareResult {
  method: "web_share" | "download_and_whatsapp";
  message: string;
}

export async function shareFileToWhatsApp(
  blob: Blob,
  filename: string,
  account: DailyAccountDetail,
  bunkName?: string
): Promise<ShareResult> {
  const text = buildWhatsAppSummaryMessage(account, bunkName);
  const file = new File([blob], filename, { type: blob.type });

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `${bunkName || "SSA BUNK ACCOUNTS"} - ${formatDisplayDate(account.account_date)}`,
      text,
      files: [file],
    });
    return {
      method: "web_share",
      message: "Device share sheet opened. Please select WhatsApp and confirm sending.",
    };
  }

  // Fallback: download the generated file and open WhatsApp with the prepared message
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");

  return {
    method: "download_and_whatsapp",
    message: `Report file (${filename}) downloaded and WhatsApp opened with the summary message. Please attach the downloaded file in WhatsApp and confirm sending.`,
  };
}
