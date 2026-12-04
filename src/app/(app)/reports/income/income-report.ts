import { incomeLinesTable } from "@/modules/exports/report-tables";
import { incomeLines, type IncomeLine } from "@/modules/reporting/income-lines";
import type { BreakdownSpec } from "../breakdown-report";

/** Income by customer, month, invoice, or payment method, or every income line. */
export const INCOME_REPORT: BreakdownSpec<IncomeLine> = {
  title: "Income",
  groupings: {
    customer: { label: "Customer", by: (l) => l.customer },
    month: { label: "Month", by: "month" },
    invoice: { label: "Invoice", by: (l) => l.invoice },
    method: { label: "Payment method", by: (l) => l.method },
  },
  load: incomeLines,
  linesTable: incomeLinesTable,
};
