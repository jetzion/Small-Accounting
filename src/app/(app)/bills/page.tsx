import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { amountPaid } from "@/modules/accounting/paid";
import { billStatus } from "@/modules/purchases/bill-math";
import { listBills } from "@/modules/purchases/bills";

async function BillList() {
  await requireSession();
  const bills = await listBills(prisma);
  const now = today();
  if (bills.length === 0) return <p className="text-muted-foreground">No bills yet.</p>;
  return (
    <table className="w-full max-w-5xl text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          <th className="py-2 font-medium">Vendor</th>
          <th className="py-2 font-medium">Bill no.</th>
          <th className="py-2 font-medium">Date</th>
          <th className="py-2 font-medium">Due</th>
          <th className="py-2 text-right font-medium">Total</th>
          <th className="py-2 text-right font-medium">Balance</th>
          <th className="py-2 pl-4 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {bills.map((bill) => {
          const paid = amountPaid(bill);
          return (
            <tr key={bill.id} className="border-b">
              <td className="py-2">
                <Link href={`/bills/${bill.id}`} className="font-medium hover:underline">
                  {bill.vendor.name}
                </Link>
              </td>
              <td className="py-2">{bill.billNumber}</td>
              <td className="py-2">{formatDate(bill.billDate)}</td>
              <td className="py-2">{formatDate(bill.dueDate)}</td>
              <td className="py-2 text-right tabular-nums">{formatUSD(bill.total)}</td>
              <td className="py-2 text-right tabular-nums">{bill.status === "void" ? "-" : formatUSD(bill.total.minus(paid))}</td>
              <td className="py-2 pl-4">
                <StatusBadge status={billStatus(bill, paid, now)} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function BillsPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-5xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Bills</h1>
        <div className="flex gap-2">
          <Link href="/bills/import" className={buttonVariants({ variant: "outline" })}>
            Import open bills
          </Link>
          <Link href="/bills/new" className={buttonVariants()}>
            New bill
          </Link>
        </div>
      </div>
      <Suspense>
        <BillList />
      </Suspense>
    </div>
  );
}
