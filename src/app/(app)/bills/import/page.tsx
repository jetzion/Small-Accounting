import { Suspense } from "react";
import { OpenItemsImport } from "@/components/import/open-items-import";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { openItemContext } from "@/modules/golive/open-items";

async function Import() {
  await requireSession();
  return <OpenItemsImport ctx={await openItemContext(prisma, "bill")} />;
}

export default function ImportOpenBillsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Import open bills</h1>
        <p className="text-sm text-muted-foreground">Bills you still owe vendors at go-live, with what you have already paid.</p>
      </div>
      <Suspense>
        <Import />
      </Suspense>
    </div>
  );
}
