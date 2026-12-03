import { Suspense } from "react";
import { AgingReport } from "@/components/reports/aging-report";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { payables } from "@/modules/reporting/aging";

async function Report({ searchParams }: { searchParams: PageProps<"/reports/payables">["searchParams"] }) {
  await requireSession();
  const { overdue } = await searchParams;
  const now = today();
  const schedule = await payables(prisma, now);
  return (
    <>
      <p className="text-sm text-muted-foreground">Open bills not yet fully paid, as of today ({formatDate(now)}).</p>
      <AgingReport
        schedule={schedule}
        overdueOnly={overdue === "1"}
        labels={{ path: "/reports/payables", party: "Vendor", partyHref: "/vendors/", docHref: "/bills/", doc: "Bill", none: "No unpaid bills." }}
      />
    </>
  );
}

export default function PayablesPage({ searchParams }: PageProps<"/reports/payables">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Accounts Payable</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
