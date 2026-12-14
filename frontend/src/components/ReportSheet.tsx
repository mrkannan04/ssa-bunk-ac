import { forwardRef } from "react";
import type { DailyAccountDetail } from "../types/accounting";
import { buildReportRows, roundMoneyNumber, safeDecimal } from "../utils/calculations";
import { formatAmount, formatDisplayDate, formatINR, formatQtyOrRate } from "../utils/format";

interface ReportSheetProps {
  account: DailyAccountDetail;
  bunkName?: string;
  exportMode?: boolean;
}

export const ReportSheet = forwardRef<HTMLDivElement, ReportSheetProps>(
  ({ account, bunkName = "SSA BUNK ACCOUNTS", exportMode = false }, ref) => {
    const { incomeRows, expenseRows } = buildReportRows(account.entries);
    const displayDate = formatDisplayDate(account.account_date);
    const isNegative = account.final_cash < 0;
    const depositDiff = roundMoneyNumber(
      safeDecimal(account.bank_cash).minus(account.final_cash)
    );

    return (
      <div
        ref={ref}
        className={
          exportMode
            ? "w-[1024px] max-w-none rounded-2xl border border-slate-300 bg-white p-7 text-slate-900"
            : "w-full rounded-2xl border border-slate-300 bg-white p-5 text-slate-900 shadow-sm sm:p-7"
        }
      >
        {/* Header matching Excel sheet */}
        <div
          className={
            exportMode
              ? "flex flex-row items-end justify-between gap-2 border-b-2 border-slate-800 pb-4"
              : "flex flex-col justify-between gap-2 border-b-2 border-slate-800 pb-4 sm:flex-row sm:items-end"
          }
        >
          <div>
            <h2
              className={
                exportMode
                  ? "text-2xl font-extrabold tracking-tight text-slate-900"
                  : "text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl"
              }
            >
              {bunkName || "SSA BUNK ACCOUNTS"}
            </h2>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Daily Petrol Bunk Accounting Statement
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-right">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Accounting Date:{" "}
            </span>
            <span className="font-mono-num text-base font-bold text-blue-900">
              {displayDate}
            </span>
          </div>
        </div>

        {/* Two Side-by-Side Excel-Style Tables */}
        <div
          className={
            exportMode
              ? "mt-5 grid grid-cols-12 gap-5"
              : "mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12"
          }
        >
          {/* LEFT SIDE: INCOME / CREDIT */}
          <div className={exportMode ? "col-span-7" : "lg:col-span-7"}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-emerald-700">
                Income / Credit (First List)
              </h3>
            </div>
            <div className={exportMode ? "overflow-visible" : "overflow-x-auto"}>
              <table className="w-full border-collapse border border-slate-300 text-sm">
                <thead>
                  <tr className="bg-emerald-700 text-white">
                    <th className="border border-slate-300 px-2.5 py-2 text-center font-bold">
                      S.NO
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                      LIST
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right font-bold">
                      QUANTITY
                    </th>
                    <th className="border border-slate-300 px-2.5 py-2 text-right font-bold">
                      RATE
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right font-bold">
                      AMOUNT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {incomeRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="border border-slate-300 px-3 py-4 text-center text-slate-400"
                      >
                        No income entries recorded
                      </td>
                    </tr>
                  ) : (
                    incomeRows.map((row, idx) => (
                      <tr key={`${row.id ?? idx}-${row.category_name_snapshot}`} className="bg-white">
                        <td className="border border-slate-300 px-2.5 py-2 text-center font-medium text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                          {row.category_name_snapshot}
                        </td>
                        <td className="font-mono-num border border-slate-300 px-2.5 py-2 text-right text-slate-700">
                          {row.calculation_type_snapshot === "quantity_rate"
                            ? formatQtyOrRate(row.quantity)
                            : "-"}
                        </td>
                        <td className="font-mono-num border border-slate-300 px-2.5 py-2 text-right text-slate-700">
                          {row.calculation_type_snapshot === "quantity_rate"
                            ? formatQtyOrRate(row.rate)
                            : "-"}
                        </td>
                        <td className="font-mono-num border border-slate-300 px-3 py-2 text-right font-bold text-slate-900">
                          {formatAmount(row.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-emerald-50">
                    <td
                      colSpan={4}
                      className="border border-slate-300 px-3 py-2.5 text-right font-extrabold text-emerald-800"
                    >
                      FIRST LIST TOTAL
                    </td>
                    <td className="font-mono-num border border-slate-300 px-3 py-2.5 text-right text-base font-extrabold text-emerald-800">
                      {formatAmount(account.income_total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT SIDE: EXPENSE / PAYMENT */}
          <div className={exportMode ? "col-span-5" : "lg:col-span-5"}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-red-700">
                Expense / Payment (Second List)
              </h3>
            </div>
            <div className={exportMode ? "overflow-visible" : "overflow-x-auto"}>
              <table className="w-full border-collapse border border-slate-300 text-sm">
                <thead>
                  <tr className="bg-red-600 text-white">
                    <th className="border border-slate-300 px-2.5 py-2 text-center font-bold">
                      S.NO
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-left font-bold">
                      LIST
                    </th>
                    <th className="border border-slate-300 px-3 py-2 text-right font-bold">
                      AMOUNT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {expenseRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="border border-slate-300 px-3 py-4 text-center text-slate-400"
                      >
                        No expense entries recorded
                      </td>
                    </tr>
                  ) : (
                    expenseRows.map((row) => (
                      <>
                        <tr key={`parent-${row.sno}-${row.name}`} className="bg-white">
                          <td className="border border-slate-300 px-2.5 py-2 text-center font-medium text-slate-600">
                            {row.sno}
                          </td>
                          <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-900">
                            {row.name}
                          </td>
                          <td className="font-mono-num border border-slate-300 px-3 py-2 text-right font-bold text-slate-900">
                            {formatAmount(row.amount)}
                          </td>
                        </tr>
                        {row.subcategories.map((sub, subIdx) => (
                          <tr
                            key={`sub-${row.sno}-${subIdx}-${sub.name}`}
                            className="bg-slate-50 text-xs text-slate-600"
                          >
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center">
                              •
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 pl-6 font-medium">
                              {sub.name}
                            </td>
                            <td className="font-mono-num border border-slate-300 px-3 py-1.5 text-right font-semibold">
                              {formatAmount(sub.amount)}
                            </td>
                          </tr>
                        ))}
                      </>
                    ))
                  )}
                  <tr className="bg-red-50">
                    <td
                      colSpan={2}
                      className="border border-slate-300 px-3 py-2.5 text-right font-extrabold text-red-800"
                    >
                      SECOND LIST TOTAL
                    </td>
                    <td className="font-mono-num border border-slate-300 px-3 py-2.5 text-right text-base font-extrabold text-red-800">
                      {formatAmount(account.expense_total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Summary Section */}
        <div
          className={
            exportMode
              ? "mt-6 grid grid-cols-4 gap-3 border-t-2 border-slate-200 pt-5"
              : "mt-6 grid grid-cols-1 gap-3 border-t-2 border-slate-200 pt-5 sm:grid-cols-2 lg:grid-cols-4"
          }
        >
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              First List Total
            </div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-emerald-800">
              {formatINR(account.income_total)}
            </div>
          </div>

          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-red-700">
              Second List Total
            </div>
            <div className="font-mono-num mt-1 text-lg font-extrabold text-red-800">
              {formatINR(account.expense_total)}
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              isNegative
                ? "border-red-300 bg-red-50"
                : "border-emerald-300 bg-emerald-50"
            }`}
          >
            <div
              className={`text-xs font-bold uppercase tracking-wider ${
                isNegative ? "text-red-700" : "text-emerald-700"
              }`}
            >
              Final Cash Balance
            </div>
            <div
              className={`font-mono-num mt-1 text-xl font-extrabold ${
                isNegative ? "text-red-700" : "text-emerald-800"
              }`}
            >
              {formatINR(account.final_cash)}
            </div>
          </div>

          <div
            className={`rounded-xl border-2 p-3.5 ${
              depositDiff < 0
                ? "border-red-400 bg-red-50"
                : "border-blue-500 bg-blue-50"
            }`}
          >
            <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Bank Deposit
            </div>
            <div className="font-mono-num mt-1 text-xl font-extrabold text-blue-900">
              {formatINR(account.bank_cash)}
            </div>
            <div
              className={`font-mono-num mt-1 text-xs font-bold ${
                depositDiff > 0
                  ? "text-emerald-700"
                  : depositDiff < 0
                  ? "text-red-600"
                  : "text-blue-700"
              }`}
            >
              Diff:{" "}
              {depositDiff > 0
                ? `+${formatINR(depositDiff)}`
                : depositDiff === 0
                ? `${formatINR(0)} (Matched)`
                : formatINR(depositDiff)}
            </div>
          </div>
        </div>

        {account.notes && account.notes.trim() !== "" && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-bold text-slate-900">Notes: </span>
            {account.notes}
          </div>
        )}
      </div>
    );
  }
);

ReportSheet.displayName = "ReportSheet";
