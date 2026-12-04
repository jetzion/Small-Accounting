import Link from "next/link";
import { Suspense } from "react";
import { ExportLinks } from "@/components/reports/export-links";
import { PeriodPicker } from "@/components/reports/period-picker";
import { ReportTableView } from "@/components/reports/report-table-view";
import { today as todayDate, toISODate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { GROUPINGS } from "@/modules/reporting/breakdown";
import { periodQuery } from "@/modules/reporting/periods";
import { reportYears } from "../report-years";
import { expenseReport, type ExpenseView } from "./expense-report";

const VIEWS: [ExpenseView, string][] = [...(Object.entries(GROUPINGS) as [ExpenseView, string][]), ["lines", "Every line"]];

async function Report({ searchParams }: { searchParams: PageProps<"/reports/expenses">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const { period, view, table, hrefs } = await expenseReport(query, today);
  const years = await reportYears(today, period.year);
  const keep = { ...periodQuery(period), by: view };

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PeriodPicker
        values={{ kind: period.kind, year: period.year, quarter: period.quarter, month: period.month, from: toISODate(period.from), to: toISODate(period.to) }}
        years={years}
        keep={{ by: view }}
      />
      <nav aria-label="Group by" className="flex flex-wrap gap-4 text-sm">
        {VIEWS.map(([v, label]) => (
          <Link key={v} href={`/reports/expenses?${new URLSearchParams({ ...periodQuery(period), by: v })}`} aria-current={v === view ? "page" : undefined} className={v === view ? "font-semibold" : "text-muted-foreground underline"}>
            {label === "Every line" ? label : `By ${label.toLowerCase()}`}
          </Link>
        ))}
      </nav>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{table.title}</h2>
          <p className="text-sm text-muted-foreground">{table.subtitle}</p>
        </div>
        <ExportLinks path="/reports/expenses/export" query={keep} />
      </div>
      <ReportTableView table={table} hrefs={hrefs} empty="No expenses in this period." />
      <p className="text-xs text-muted-foreground">Cash basis: expenses when paid, net of refunds. The total equals total expenses on the Profit &amp; Loss.</p>
    </div>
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
