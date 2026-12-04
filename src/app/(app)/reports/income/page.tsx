import { Suspense } from "react";
import { BreakdownReportView } from "@/components/reports/breakdown-report-view";
import { today as todayDate } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { breakdownReport, viewLinks } from "../breakdown-report";
import { reportYears } from "../report-years";
import { INCOME_REPORT } from "./income-report";

async function Report({ searchParams }: { searchParams: PageProps<"/reports/income">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const report = await breakdownReport(INCOME_REPORT, query, today);
  return (
    <BreakdownReportView
      path="/reports/income"
      report={report}
      views={viewLinks(INCOME_REPORT)}
      years={await reportYears(today, report.period.year)}
      empty="No income in this period."
      note="Cash basis: income when payments are received, net of refunds. The total equals total income on the Profit & Loss."
    />
  );
}

export default function IncomeReportPage({ searchParams }: PageProps<"/reports/income">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Income report</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
