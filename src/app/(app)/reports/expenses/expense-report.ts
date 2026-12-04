import { prisma } from "@/lib/db";
import { breakdownTable, expenseLinesTable } from "@/modules/exports/report-tables";
import { breakdown, GROUPINGS, type Grouping } from "@/modules/reporting/breakdown";
import { expenseLines } from "@/modules/reporting/expense-lines";
import { priorYear, readPeriod } from "@/modules/reporting/periods";

export type ExpenseView = Grouping | "lines";

/** The view the query asks for; by category when missing or unknown. */
export const readView = (by: string | undefined): ExpenseView => (by === "lines" || (by !== undefined && by in GROUPINGS) ? (by as ExpenseView) : "category");

/** The expense report for a query: grouped beside last year, or every line with links to its records. */
export async function expenseReport(query: Record<string, string | undefined>, today: Date) {
  const period = readPeriod(query, today);
  const view = readView(query.by);
  if (view === "lines") {
    const lines = await expenseLines(prisma, period.from, period.to);
    return { period, view, table: expenseLinesTable(lines, period.label), hrefs: [...lines.map((l) => l.href), null] };
  }
  const prior = priorYear(period);
  const [current, before] = await Promise.all([expenseLines(prisma, period.from, period.to), expenseLines(prisma, prior.from, prior.to)]);
  return { period, view, table: breakdownTable("Expenses", breakdown(current, before, view), view, { period: period.label, prior: prior.label }), hrefs: [] };
}
