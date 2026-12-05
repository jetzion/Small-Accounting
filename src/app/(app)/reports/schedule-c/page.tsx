import { Suspense } from "react";
import { ExportLinks } from "@/components/reports/export-links";
import { PeriodPicker } from "@/components/reports/period-picker";
import { ScheduleCTable } from "@/components/reports/schedule-c-table";
import { today as todayDate, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { scheduleCTable } from "@/modules/exports/report-tables";
import { periodQuery, readPeriod } from "@/modules/reporting/periods";
import { scheduleC } from "@/modules/reporting/schedule-c";

async function Report({ searchParams }: { searchParams: PageProps<"/reports/schedule-c">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const p = readPeriod(query, today);
  const summary = await scheduleC(prisma, p.from, p.to);
  const table = scheduleCTable(summary, p.label);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PeriodPicker values={{ kind: p.kind, year: p.year, quarter: p.quarter, month: p.month, from: toISODate(p.from), to: toISODate(p.to) }} />
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{table.title}</h2>
          <p className="text-sm text-muted-foreground">{table.subtitle}</p>
        </div>
        <ExportLinks path="/reports/schedule-c/export" query={periodQuery(p)} />
      </div>
      <ScheduleCTable summary={summary} />
      <p className="text-xs text-muted-foreground">
        Cash basis: expenses when paid, net of refunds, rolled up to top-level categories. Paid by company is paid from business accounts and cards; paid by owner is paid personally. Net equals net income on the Profit &amp; Loss.
      </p>
    </div>
  );
}

export default function ScheduleCPage({ searchParams }: PageProps<"/reports/schedule-c">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Schedule C summary</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
