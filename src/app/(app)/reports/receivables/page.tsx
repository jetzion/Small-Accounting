import { Suspense } from "react";
import { AgingReport } from "@/components/reports/aging-report";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { receivables } from "@/modules/reporting/aging";

async function Report({ searchParams }: { searchParams: PageProps<"/reports/receivables">["searchParams"] }) {
  await requireSession();
  const { overdue } = await searchParams;
  const now = today();
  const schedule = await receivables(prisma, now);
  return (
    <>
      <p className="text-sm text-muted-foreground">Sent invoices not yet fully paid, as of today ({formatDate(now)}).</p>
      <AgingReport
        schedule={schedule}
        overdueOnly={overdue === "1"}
        labels={{ path: "/reports/receivables", party: "Customer", partyHref: "/customers/", docHref: "/invoices/", doc: "Invoice", none: "No unpaid invoices." }}
      />
    </>
  );
}

export default function ReceivablesPage({ searchParams }: PageProps<"/reports/receivables">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Accounts Receivable</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
