import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { amountPaid } from "@/modules/accounting/paid";
import { invoiceStatus } from "@/modules/sales/invoice-math";
import { listInvoices } from "@/modules/sales/invoices";

async function InvoiceList() {
  await requireSession();
  const invoices = await listInvoices(prisma);
  const now = today();
  if (invoices.length === 0) return <p className="text-muted-foreground">No invoices yet.</p>;
  return (
    <table className="w-full max-w-5xl text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          <th className="py-2 font-medium">Number</th>
          <th className="py-2 font-medium">Customer</th>
          <th className="py-2 font-medium">Date</th>
          <th className="py-2 font-medium">Due</th>
          <th className="py-2 text-right font-medium">Total</th>
          <th className="py-2 text-right font-medium">Balance</th>
          <th className="py-2 pl-4 font-medium">Status</th>
        </tr>
      </thead>
      <tbody>
        {invoices.map((inv) => {
          const paid = amountPaid(inv);
          return (
            <tr key={inv.id} className="border-b">
              <td className="py-2">
                <Link href={`/invoices/${inv.id}`} className="font-medium hover:underline">
                  {inv.number ?? "Draft"}
                </Link>
              </td>
              <td className="py-2">{inv.customer.name}</td>
              <td className="py-2">{formatDate(inv.invoiceDate)}</td>
              <td className="py-2">{formatDate(inv.dueDate)}</td>
              <td className="py-2 text-right tabular-nums">{formatUSD(inv.total)}</td>
              <td className="py-2 text-right tabular-nums">{inv.status === "void" ? "-" : formatUSD(inv.total.minus(paid))}</td>
              <td className="py-2 pl-4">
                <StatusBadge status={invoiceStatus(inv, paid, now)} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function InvoicesPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-5xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Invoices</h1>
        <div className="flex gap-2">
          <Link href="/invoices/import" className={buttonVariants({ variant: "outline" })}>
            Import open invoices
          </Link>
          <Link href="/invoices/new" className={buttonVariants()}>
            New invoice
          </Link>
        </div>
      </div>
      <Suspense>
        <InvoiceList />
      </Suspense>
    </div>
  );
}
