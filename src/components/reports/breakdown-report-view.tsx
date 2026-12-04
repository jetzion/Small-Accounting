import Link from "next/link";
import type { BreakdownReport } from "@/app/(app)/reports/breakdown-report";
import { toISODate } from "@/lib/dates";
import { periodQuery } from "@/modules/reporting/periods";
import { ExportLinks } from "./export-links";
import { PeriodPicker } from "./period-picker";
import { ReportTableView } from "./report-table-view";

/** Period picker, view links, downloads, and the table of a grouped report at `path`. */
export function BreakdownReportView({ path, report, views, years, empty, note }: { path: string; report: BreakdownReport; views: [string, string][]; years: number[]; empty: string; note: string }) {
  const { period, view, table, hrefs } = report;
  const p = period;
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PeriodPicker values={{ kind: p.kind, year: p.year, quarter: p.quarter, month: p.month, from: toISODate(p.from), to: toISODate(p.to) }} years={years} keep={{ by: view }} />
      <nav aria-label="Group by" className="flex flex-wrap gap-4 text-sm">
        {views.map(([v, label]) => (
          <Link key={v} href={`${path}?${new URLSearchParams({ ...periodQuery(p), by: v })}`} aria-current={v === view ? "page" : undefined} className={v === view ? "font-semibold" : "text-muted-foreground underline"}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{table.title}</h2>
          <p className="text-sm text-muted-foreground">{table.subtitle}</p>
        </div>
        <ExportLinks path={`${path}/export`} query={{ ...periodQuery(p), by: view }} />
      </div>
      <ReportTableView table={table} hrefs={hrefs} empty={empty} />
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
