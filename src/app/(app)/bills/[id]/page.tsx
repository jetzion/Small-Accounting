import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BillActions } from "@/components/bills/bill-actions";
import { PaymentsSection } from "@/components/payments/payments-section";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, today, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { amountPaid } from "@/modules/accounting/paid";
import { PAYING_KINDS } from "@/modules/banking/kinds";
import { billStatus } from "@/modules/purchases/bill-math";
import { getSettings } from "@/modules/settings/settings";
import { recordBillPaymentAction, recordVendorRefundAction, voidBillPaymentAction, voidVendorRefundAction } from "../payment-actions";

async function BillDetail({ params }: { params: PageProps<"/bills/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const bill = await prisma.vendorBill.findUnique({
    where: { id },
    include: {
      vendor: true,
      items: { orderBy: { position: "asc" }, include: { category: { include: { parent: true } } } },
      payments: {
        include: { bankAccount: true, refunds: { include: { bankAccount: true }, orderBy: { refundDate: "asc" } } },
        orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!bill) notFound();
  const paid = amountPaid(bill);
  const [accounts, settings] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { isActive: true, kind: { in: PAYING_KINDS } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    getSettings(prisma),
  ]);
  const defaultAccountId = accounts.find((a) => a.id === settings.defaultBankAccountId)?.id ?? accounts[0]?.id ?? "";

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="flex items-center gap-3 text-2xl font-semibold">
            {bill.billNumber ? `Bill ${bill.billNumber}` : "Bill"}
            <StatusBadge status={billStatus(bill, paid, today())} />
          </h1>
          <Link href={`/vendors/${bill.vendorId}`} className="text-muted-foreground hover:underline">
            {bill.vendor.name}
          </Link>
        </div>
        <BillActions id={bill.id} status={bill.status} />
      </div>

      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">Bill date</dt>
          <dd>{formatDate(bill.billDate)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Due date</dt>
          <dd>{formatDate(bill.dueDate)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Paid</dt>
          <dd className="tabular-nums">{formatUSD(paid)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Balance</dt>
          <dd className="font-medium tabular-nums">{bill.status === "void" ? "-" : formatUSD(bill.total.minus(paid))}</dd>
        </div>
      </dl>
      {bill.description && <p>{bill.description}</p>}

      <table className="w-full text-sm">
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className="py-2 font-medium">Item</th>
            <th className="py-2 font-medium">Category</th>
            <th className="py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item) => (
            <tr key={item.id} className="border-b">
              <td className="py-2">{item.description}</td>
              <td className="py-2">{item.category.parent ? `${item.category.parent.name} > ${item.category.name}` : item.category.name}</td>
              <td className="py-2 text-right tabular-nums">{formatUSD(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ml-auto grid w-72 grid-cols-2 gap-2 text-sm">
        <dt className="font-medium">Total</dt>
        <dd className="text-right font-medium tabular-nums">{formatUSD(bill.total)}</dd>
      </dl>

      {bill.status !== "draft" && (
        <PaymentsSection
          direction="out"
          canPay={bill.status === "open" && bill.total.minus(paid).greaterThan(0)}
          actions={{
            record: recordBillPaymentAction.bind(null, id),
            refund: (paymentId) => recordVendorRefundAction.bind(null, id, paymentId),
            voidPayment: (paymentId) => voidBillPaymentAction.bind(null, id, paymentId),
            voidRefund: (refundId) => voidVendorRefundAction.bind(null, id, refundId),
          }}
          balance={bill.total.minus(paid)}
          priorPaid={bill.priorPaid}
          payments={bill.payments}
          accounts={accounts}
          defaultAccountId={defaultAccountId}
          today={todayISO()}
          ownerCanPay
        />
      )}

      {bill.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">{bill.notes}</p>}
      {bill.voidReason && <p className="text-sm text-destructive">Voided: {bill.voidReason}</p>}
    </div>
  );
}

export default function BillPage({ params }: PageProps<"/bills/[id]">) {
  return (
    <Suspense>
      <BillDetail params={params} />
    </Suspense>
  );
}
