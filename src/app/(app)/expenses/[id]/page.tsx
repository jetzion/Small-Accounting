import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ExpenseActions } from "@/components/expenses/expense-actions";
import { ExpenseRefunds } from "@/components/expenses/expense-refunds";
import { AttachedReceipts } from "@/components/receipts/attached-receipts";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { requireSession } from "@/lib/session";
import { paidFromName } from "@/modules/purchases/paid-by-owner";
import { refundable } from "@/modules/accounting/paid";
import { PAYING_KINDS } from "@/modules/banking/kinds";


async function ExpenseDetail({ params }: { params: PageProps<"/expenses/[id]">["params"] }) {
  const { user } = await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const expense = await prisma.expense.findUnique({
    where: { id },
    include: {
      vendor: true,
      category: { include: { parent: true } },
      bankAccount: true,
      refunds: { include: { bankAccount: true }, orderBy: [{ refundDate: "asc" }, { createdAt: "asc" }] },
      receipts: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!expense) notFound();
  const accounts = await prisma.bankAccount.findMany({ where: { isActive: true, kind: { in: PAYING_KINDS } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const left = refundable(expense);
  const category = expense.category.parent ? `${expense.category.parent.name} > ${expense.category.name}` : expense.category.name;
  const detail: [string, React.ReactNode][] = [
    ["Date paid", formatDate(expense.expenseDate)],
    ["Amount", formatUSD(expense.amount)],
    ["Category", category],
    ["Paid from", `${paidFromName(expense.bankAccount)} (${METHOD_LABELS[expense.method]})`],
    ["Vendor", expense.vendor ? <Link href={`/vendors/${expense.vendor.id}`} className="hover:underline">{expense.vendor.name}</Link> : "-"],
    ["Reference", expense.reference ?? "-"],
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <h1 className="flex items-center gap-3 text-2xl font-semibold">
          {expense.description}
          <StatusBadge status={expense.status} />
        </h1>
        <ExpenseActions id={expense.id} status={expense.status} today={todayISO()} isAdmin={user.role === "admin"} />
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
        {detail.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {expense.status !== "draft" && (
        <ExpenseRefunds
          expenseId={expense.id}
          canRefund={expense.status === "posted" && left.greaterThan(0) && accounts.length > 0}
          refundable={left}
          refunds={expense.refunds}
          accounts={accounts}
          defaultAccountId={accounts.find((a) => a.id === expense.bankAccountId)?.id ?? accounts[0]?.id ?? ""}
          today={todayISO()}
        />
      )}
      <AttachedReceipts receipts={expense.receipts} target={`expense:${expense.id}`} canUpload={expense.status !== "void"} />
      {expense.notes && <p className="whitespace-pre-line text-sm text-muted-foreground">{expense.notes}</p>}
      {expense.status === "draft" && <p className="text-sm text-muted-foreground">Draft: not in the books until posted.</p>}
      {expense.voidReason && <p className="text-sm text-destructive">Voided: {expense.voidReason}</p>}
    </div>
  );
}

export default function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  return (
    <Suspense>
      <ExpenseDetail params={params} />
    </Suspense>
  );
}
