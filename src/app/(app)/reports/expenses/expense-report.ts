import { expenseLinesTable } from "@/modules/exports/report-tables";
import { expenseLines, type ExpenseLine } from "@/modules/reporting/expense-lines";
import type { BreakdownSpec } from "../breakdown-report";

/** Expenses by category, vendor, month, or the account paid from, or every expense line. */
export const EXPENSE_REPORT: BreakdownSpec<ExpenseLine> = {
  title: "Expenses",
  groupings: {
    category: { label: "Category", by: (l) => l.category },
    vendor: { label: "Vendor", by: (l) => l.vendor },
    month: { label: "Month", by: "month" },
    account: { label: "Paid from", by: (l) => l.paidFrom },
  },
  load: expenseLines,
  linesTable: expenseLinesTable,
};
