import Link from "next/link";
import { Suspense } from "react";
import { ReceiptUpload } from "@/components/receipts/receipt-forms";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { listReceipts } from "@/modules/receipts/receipts";
import { transactionLabel } from "@/modules/receipts/target-labels";

async function Receipts() {
  await requireSession();
  const receipts = await listReceipts(prisma);
  const copies = new Map<string, number>();
  for (const r of receipts) copies.set(r.sha256, (copies.get(r.sha256) ?? 0) + 1);

  if (receipts.length === 0) return <p className="text-muted-foreground">No receipts yet.</p>;
  return (
    <table className="w-full max-w-5xl text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          <th className="py-2 font-medium">Uploaded</th>
          <th className="py-2 font-medium">File</th>
          <th className="py-2 font-medium">Attached to</th>
        </tr>
      </thead>
      <tbody>
        {receipts.map((r) => (
          <tr key={r.id} className="border-b">
            <td className="py-2 whitespace-nowrap">{formatTimestamp(r.createdAt)}</td>
            <td className="py-2">
              <Link href={`/receipts/${r.id}`} className="font-medium hover:underline">
                {r.fileName}
              </Link>
              {copies.get(r.sha256)! > 1 && <span className="ml-2 text-xs text-amber-700">Same file uploaded more than once</span>}
            </td>
            <td className="py-2">
              {r.expense ? (
                <Link href={`/expenses/${r.expense.id}`} className="hover:underline">
                  {formatDate(r.expense.expenseDate)} - {r.expense.description} - {formatUSD(r.expense.amount)}
                </Link>
              ) : r.manualTransaction ? (
                <Link href={`/transactions/${r.manualTransaction.id}`} className="hover:underline">
                  {transactionLabel(r.manualTransaction)}
                </Link>
              ) : r.rejectedAt ? (
                <span className="text-destructive">Rejected</span>
              ) : (
                <span className="text-muted-foreground">Not attached</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function ReceiptsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Receipts</h1>
      <ReceiptUpload />
      <Suspense>
        <Receipts />
      </Suspense>
    </div>
  );
}
