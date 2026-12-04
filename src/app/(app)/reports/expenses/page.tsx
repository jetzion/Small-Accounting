import { Suspense } from "react";
import { BreakdownReportView } from "@/components/reports/breakdown-report-view";
import { today as todayDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { breakdownReport, viewLinks } from "../breakdown-report";
import { reportYears } from "../report-years";
import { EXPENSE_REPORT } from "./expense-report";

async function Report({ searchParams }: { searchParams: PageProps<"/reports/expenses">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const report = await breakdownReport(EXPENSE_REPORT, query, today);
  return (
    <BreakdownReportView
      path="/reports/expenses"
      report={report}
      views={viewLinks(EXPENSE_REPORT)}
      years={await reportYears(today, report.period.year)}
      empty="No expenses in this period."
      note="Cash basis: expenses when paid, net of refunds. The total equals total expenses on the Profit & Loss."
    />
  );
}

export default function ExpensesReportPage({ searchParams }: PageProps<"/reports/expenses">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Expense report</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
