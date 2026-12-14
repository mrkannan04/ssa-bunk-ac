import ExcelJS from "exceljs";
import type { DailyAccountDetail } from "../types/accounting";
import { buildReportRows } from "./calculations";
import { formatDisplayDate } from "./format";

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

const MONEY_FORMAT = "#,##0.00";
const QTY_FORMAT = "#,##0.00";

export async function createExcelBlob(
  account: DailyAccountDetail,
  bunkName = "SSA BUNK ACCOUNTS"
): Promise<Blob> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SSA BUNK ACCOUNTS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Daily Account", {
    views: [{ showGridLines: true }],
  });

  const { incomeRows, expenseRows } = buildReportRows(account.entries);
  const displayDate = formatDisplayDate(account.account_date);

  // Title & Date banner
  sheet.mergeCells("A1:I1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = bunkName || "SSA BUNK ACCOUNTS";
  titleCell.font = { name: "Calibri", size: 16, bold: true, color: { argb: "FF0F172A" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 28;

  sheet.mergeCells("A2:I2");
  const dateCell = sheet.getCell("A2");
  dateCell.value = `Date: ${displayDate}`;
  dateCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF1D4ED8" } };
  dateCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(2).height = 22;

  // Section Headers (Row 4)
  sheet.mergeCells("A4:E4");
  const leftTitle = sheet.getCell("A4");
  leftTitle.value = "INCOME / CREDIT (FIRST LIST)";
  leftTitle.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
  leftTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16A34A" } };
  leftTitle.alignment = { horizontal: "center", vertical: "middle" };

  sheet.mergeCells("G4:I4");
  const rightTitle = sheet.getCell("G4");
  rightTitle.value = "EXPENSE / PAYMENT (SECOND LIST)";
  rightTitle.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
  rightTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDC2626" } };
  rightTitle.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(4).height = 22;

  // Column Headers (Row 5)
  const leftHeaders = ["S.NO", "LIST", "QUANTITY", "RATE", "AMOUNT"];
  leftHeaders.forEach((h, i) => {
    const cell = sheet.getCell(5, i + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: i === 0 ? "center" : i === 1 ? "left" : "right" };
  });

  const rightHeaders = ["S.NO", "LIST", "AMOUNT"];
  rightHeaders.forEach((h, i) => {
    const cell = sheet.getCell(5, i + 7);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FF1E293B" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: i === 0 ? "center" : i === 1 ? "left" : "right" };
  });
  sheet.getRow(5).height = 20;

  // Populate Income rows starting at row 6
  const startRow = 6;
  incomeRows.forEach((item, idx) => {
    const r = startRow + idx;
    const cSno = sheet.getCell(r, 1);
    const cList = sheet.getCell(r, 2);
    const cQty = sheet.getCell(r, 3);
    const cRate = sheet.getCell(r, 4);
    const cAmt = sheet.getCell(r, 5);

    cSno.value = idx + 1;
    cSno.alignment = { horizontal: "center" };
    cList.value = item.category_name_snapshot;

    if (item.calculation_type_snapshot === "quantity_rate") {
      cQty.value = Number(item.quantity ?? 0);
      cQty.numFmt = QTY_FORMAT;
      cRate.value = Number(item.rate ?? 0);
      cRate.numFmt = QTY_FORMAT;
      cAmt.value = { formula: `ROUND(C${r}*D${r},2)`, result: Number(item.amount) };
    } else {
      cQty.value = null;
      cRate.value = null;
      cAmt.value = Number(item.amount);
    }
    cAmt.numFmt = MONEY_FORMAT;
    cAmt.font = { bold: true };

    [cSno, cList, cQty, cRate, cAmt].forEach((cell) => {
      cell.border = THIN_BORDER;
    });
  });

  const incomeTotalRow = startRow + Math.max(incomeRows.length, 1);
  sheet.getCell(incomeTotalRow, 2).value = "FIRST LIST TOTAL";
  sheet.getCell(incomeTotalRow, 2).font = { bold: true, color: { argb: "FF15803D" } };
  const incTotalCell = sheet.getCell(incomeTotalRow, 5);
  if (incomeRows.length > 0) {
    incTotalCell.value = {
      formula: `SUM(E${startRow}:E${startRow + incomeRows.length - 1})`,
      result: Number(account.income_total),
    };
  } else {
    incTotalCell.value = 0;
  }
  incTotalCell.numFmt = MONEY_FORMAT;
  incTotalCell.font = { bold: true, color: { argb: "FF15803D" } };
  for (let col = 1; col <= 5; col++) {
    const cell = sheet.getCell(incomeTotalRow, col);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
    cell.border = THIN_BORDER;
  }

  // Populate Expense rows starting at row 6 (keep track of parent rows vs subcategory rows so SUM never double-counts!)
  let expRowCursor = startRow;
  const topLevelAmountCells: string[] = [];

  for (const item of expenseRows) {
    const parentRow = expRowCursor;
    const cSno = sheet.getCell(parentRow, 7);
    const cList = sheet.getCell(parentRow, 8);
    const cAmt = sheet.getCell(parentRow, 9);

    cSno.value = item.sno;
    cSno.alignment = { horizontal: "center" };
    cList.value = item.name;
    cList.font = { bold: item.subcategories.length > 0 };

    if (item.subcategories.length > 0) {
      const subStart = parentRow + 1;
      const subEnd = parentRow + item.subcategories.length;
      cAmt.value = {
        formula: `SUM(I${subStart}:I${subEnd})`,
        result: Number(item.amount),
      };
      cAmt.font = { bold: true };
      topLevelAmountCells.push(`I${parentRow}`);
      [cSno, cList, cAmt].forEach((cell) => {
        cell.border = THIN_BORDER;
      });
      expRowCursor++;

      for (const sub of item.subcategories) {
        const sr = expRowCursor;
        const scSno = sheet.getCell(sr, 7);
        const scList = sheet.getCell(sr, 8);
        const scAmt = sheet.getCell(sr, 9);
        scSno.value = "";
        scList.value = `   • ${sub.name}`;
        scList.font = { size: 10, color: { argb: "FF475569" } };
        scAmt.value = Number(sub.amount);
        scAmt.numFmt = MONEY_FORMAT;
        scAmt.font = { size: 10, color: { argb: "FF475569" } };
        [scSno, scList, scAmt].forEach((cell) => {
          cell.border = THIN_BORDER;
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        });
        expRowCursor++;
      }
    } else {
      cAmt.value = Number(item.amount);
      cAmt.font = { bold: true };
      topLevelAmountCells.push(`I${parentRow}`);
      [cSno, cList, cAmt].forEach((cell) => {
        cell.border = THIN_BORDER;
      });
      expRowCursor++;
    }
    cAmt.numFmt = MONEY_FORMAT;
  }

  const expenseTotalRow = Math.max(expRowCursor, startRow + 1);
  sheet.getCell(expenseTotalRow, 8).value = "SECOND LIST TOTAL";
  sheet.getCell(expenseTotalRow, 8).font = { bold: true, color: { argb: "FFB91C1C" } };
  const expTotalCell = sheet.getCell(expenseTotalRow, 9);
  if (topLevelAmountCells.length > 0) {
    expTotalCell.value = {
      formula: topLevelAmountCells.join("+"),
      result: Number(account.expense_total),
    };
  } else {
    expTotalCell.value = 0;
  }
  expTotalCell.numFmt = MONEY_FORMAT;
  expTotalCell.font = { bold: true, color: { argb: "FFB91C1C" } };
  for (let col = 7; col <= 9; col++) {
    const cell = sheet.getCell(expenseTotalRow, col);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
    cell.border = THIN_BORDER;
  }

  // Final Cash & Bank Deposit summary block
  const summaryStart = Math.max(incomeTotalRow, expenseTotalRow) + 2;
  const finalCashRow = summaryStart + 2;
  const bankDepositRow = summaryStart + 3;
  const depositDiff = Number((Number(account.bank_cash) - Number(account.final_cash)).toFixed(2));
  const summaryItems: Array<{ label: string; formula?: string; result: number; highlight?: boolean }> = [
    {
      label: "FIRST LIST TOTAL (INCOME)",
      formula: `E${incomeTotalRow}`,
      result: Number(account.income_total),
    },
    {
      label: "SECOND LIST TOTAL (EXPENSE)",
      formula: `I${expenseTotalRow}`,
      result: Number(account.expense_total),
    },
    {
      label: "FINAL CASH BALANCE",
      formula: `E${incomeTotalRow}-I${expenseTotalRow}`,
      result: Number(account.final_cash),
      highlight: true,
    },
    {
      label: "BANK DEPOSIT",
      result: Number(account.bank_cash),
      highlight: true,
    },
    {
      label: "DEPOSIT DIFFERENCE (+ / -)",
      formula: `I${bankDepositRow}-I${finalCashRow}`,
      result: depositDiff,
      highlight: true,
    },
  ];

  summaryItems.forEach((s, idx) => {
    const r = summaryStart + idx;
    sheet.mergeCells(`G${r}:H${r}`);
    const labelCell = sheet.getCell(r, 7);
    labelCell.value = s.label;
    labelCell.font = {
      bold: true,
      size: s.highlight ? 12 : 10,
      color: { argb: s.highlight ? (account.final_cash < 0 ? "FFB91C1C" : "FF1D4ED8") : "FF1E293B" },
    };

    const valCell = sheet.getCell(r, 9);
    valCell.value = s.formula ? { formula: s.formula, result: s.result } : s.result;
    valCell.numFmt = MONEY_FORMAT;
    valCell.font = {
      bold: true,
      size: s.highlight ? 12 : 10,
      color: { argb: s.highlight ? (account.final_cash < 0 ? "FFB91C1C" : "FF1D4ED8") : "FF0F172A" },
    };

    for (let col = 7; col <= 9; col++) {
      const c = sheet.getCell(r, col);
      c.border = THIN_BORDER;
      if (s.highlight) {
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: account.final_cash < 0 ? "FFFEF2F2" : "FFEFF6FF" },
        };
      }
    }
  });

  // Column widths
  sheet.columns = [
    { width: 7 },  // A: S.NO
    { width: 24 }, // B: LIST
    { width: 14 }, // C: QUANTITY
    { width: 14 }, // D: RATE
    { width: 17 }, // E: AMOUNT
    { width: 4 },  // F: spacer
    { width: 7 },  // G: S.NO
    { width: 24 }, // H: LIST
    { width: 18 }, // I: AMOUNT
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function downloadExcel(
  account: DailyAccountDetail,
  bunkName?: string
): Promise<void> {
  const blob = await createExcelBlob(account, bunkName);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `SSA-BUNK-ACCOUNTS-${account.account_date}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
