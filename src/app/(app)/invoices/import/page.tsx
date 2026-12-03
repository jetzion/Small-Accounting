import { Suspense } from "react";
import { OpenItemsImport } from "@/components/import/open-items-import";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { openItemContext } from "@/modules/golive/open-items";

async function Import() {
  await requireSession();
  return <OpenItemsImport ctx={await openItemContext(prisma, "invoice")} />;
}

export default function ImportOpenInvoicesPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Import open invoices</h1>
        <p className="text-sm text-muted-foreground">Invoices your customers still owe at go-live, with what they have already paid.</p>
      </div>
      <Suspense>
        <Import />
      </Suspense>
    </div>
  );
}
