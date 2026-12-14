import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { DailyAccountDetail } from "../types/accounting";
import { buildReportRows, roundMoneyNumber, safeDecimal } from "./calculations";
import { formatAmount, formatDisplayDate, formatQtyOrRate } from "./format";

export function buildPdfDocument(account: DailyAccountDetail, bunkName = "SSA BUNK ACCOUNTS"): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const margin = 12;
  const displayDate = formatDisplayDate(account.account_date);
  const { incomeRows, expenseRows } = buildReportRows(account.entries);

  // Header
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, 10, pageWidth - margin * 2, 18, "F");
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, 10, pageWidth - margin * 2, 18, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(bunkName || "SSA BUNK ACCOUNTS", margin + 4, 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text("Daily Bunk Accounting Report", margin + 4, 24);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(30, 64, 175);
  doc.text(`DATE: ${displayDate}`, pageWidth - margin - 4, 20, { align: "right" });

  // Side-by-side tables
  const leftTableWidth = 114;
  const gap = 6;
  const rightStartX = margin + leftTableWidth + gap;
  const rightTableWidth = pageWidth - margin - rightStartX; // 66mm
  const startY = 33;

  // Left section title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(21, 128, 61);
  doc.text("INCOME / CREDIT (FIRST LIST)", margin, startY);

  doc.setTextColor(185, 28, 28);
  doc.text("EXPENSE / PAYMENT (SECOND LIST)", rightStartX, startY);

  const incomeBody = incomeRows.map((row, idx) => [
    String(idx + 1),
    row.category_name_snapshot,
    row.calculation_type_snapshot === "quantity_rate" ? formatQtyOrRate(row.quantity) : "-",
    row.calculation_type_snapshot === "quantity_rate" ? formatQtyOrRate(row.rate) : "-",
    formatAmount(row.amount),
  ]);

  incomeBody.push([
    "",
    "FIRST LIST TOTAL",
    "",
    "",
    formatAmount(account.income_total),
  ]);

  autoTable(doc, {
    startY: startY + 2,
    margin: { left: margin, right: pageWidth - margin - leftTableWidth },
    tableWidth: leftTableWidth,
    head: [["S.NO", "LIST", "QTY", "RATE", "AMOUNT"]],
    body: incomeBody,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      cellPadding: 2,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [22, 163, 74],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 11 },
      1: { halign: "left", cellWidth: 38 },
      2: { halign: "right", cellWidth: 20 },
      3: { halign: "right", cellWidth: 19 },
      4: { halign: "right", cellWidth: 26, fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.row.index === incomeBody.length - 1) {
        data.cell.styles.fillColor = [240, 253, 244];
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.textColor = [21, 128, 61];
      }
    },
  });

  const leftFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  // Right table body (main categories + indented subcategories)
  const expenseBody: Array<Array<string>> = [];
  const totalRowIndices = new Set<number>();
  const subRowIndices = new Set<number>();

  for (const row of expenseRows) {
    expenseBody.push([String(row.sno), row.name, formatAmount(row.amount)]);
    for (const sub of row.subcategories) {
      subRowIndices.add(expenseBody.length);
      expenseBody.push(["", `  - ${sub.name}`, formatAmount(sub.amount)]);
    }
  }
  totalRowIndices.add(expenseBody.length);
  expenseBody.push(["", "SECOND LIST TOTAL", formatAmount(account.expense_total)]);

  autoTable(doc, {
    startY: startY + 2,
    margin: { left: rightStartX, right: margin },
    tableWidth: rightTableWidth,
    head: [["NO", "LIST", "AMOUNT"]],
    body: expenseBody,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      cellPadding: 2,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [220, 38, 38],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { halign: "left", cellWidth: 32 },
      2: { halign: "right", cellWidth: 24, fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "body") {
        if (totalRowIndices.has(data.row.index)) {
          data.cell.styles.fillColor = [254, 242, 242];
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.textColor = [185, 28, 28];
        } else if (subRowIndices.has(data.row.index)) {
          data.cell.styles.fillColor = [248, 250, 252];
          data.cell.styles.fontSize = 7.8;
          data.cell.styles.textColor = [71, 85, 105];
          data.cell.styles.fontStyle = "normal";
        }
      }
    },
  });

  const rightFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const summaryStartY = Math.max(leftFinalY, rightFinalY) + 8;

  // Summary Box
  const isNegative = account.final_cash < 0;
  const depositDiff = roundMoneyNumber(
    safeDecimal(account.bank_cash).minus(account.final_cash)
  );
  const diffLabel =
    depositDiff > 0
      ? `+Rs. ${formatAmount(depositDiff)}`
      : depositDiff < 0
      ? `-Rs. ${formatAmount(Math.abs(depositDiff))}`
      : "Rs. 0.00 (Matched)";

  autoTable(doc, {
    startY: summaryStartY,
    margin: { left: margin, right: margin },
    head: [["ACCOUNT SUMMARY", "AMOUNT (INR)"]],
    body: [
      ["FIRST LIST TOTAL (INCOME)", `Rs. ${formatAmount(account.income_total)}`],
      ["SECOND LIST TOTAL (EXPENSES)", `Rs. ${formatAmount(account.expense_total)}`],
      ["FINAL CASH BALANCE", `Rs. ${formatAmount(account.final_cash)}`],
      ["BANK DEPOSIT", `Rs. ${formatAmount(account.bank_cash)}`],
      ["DEPOSIT DIFFERENCE (+ / -)", diffLabel],
    ],
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 10,
      cellPadding: 3,
      lineColor: [203, 213, 225],
      lineWidth: 0.3,
    },
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { fontStyle: "bold", textColor: [30, 41, 59] },
      1: { halign: "right", fontStyle: "bold" },
    },
    didParseCell(data) {
      if (data.section === "body") {
        if (data.row.index === 0 && data.column.index === 1) {
          data.cell.styles.textColor = [21, 128, 61];
        } else if (data.row.index === 1 && data.column.index === 1) {
          data.cell.styles.textColor = [185, 28, 28];
        } else if (data.row.index === 2 || data.row.index === 3) {
          data.cell.styles.fillColor = isNegative ? [254, 242, 242] : [239, 246, 255];
          data.cell.styles.textColor = isNegative ? [185, 28, 28] : [29, 78, 216];
          data.cell.styles.fontSize = 11;
        } else if (data.row.index === 4) {
          data.cell.styles.fillColor = depositDiff < 0 ? [254, 242, 242] : [240, 253, 244];
          data.cell.styles.textColor =
            depositDiff < 0 ? [185, 28, 28] : depositDiff > 0 ? [21, 128, 61] : [29, 78, 216];
          data.cell.styles.fontSize = 10.5;
        }
      }
    },
  });

  if (account.notes && account.notes.trim()) {
    const afterSummaryY =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text("Notes:", margin, afterSummaryY);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(account.notes, pageWidth - margin * 2), margin, afterSummaryY + 4.5);
  }

  return doc;
}

export function createPdfBlob(account: DailyAccountDetail, bunkName?: string): Blob {
  const doc = buildPdfDocument(account, bunkName);
  return doc.output("blob");
}

export function downloadPdf(account: DailyAccountDetail, bunkName?: string): void {
  const doc = buildPdfDocument(account, bunkName);
  doc.save(`SSA-BUNK-ACCOUNTS-${account.account_date}.pdf`);
}
