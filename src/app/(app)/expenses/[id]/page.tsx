import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ExpenseActions } from "@/components/expenses/expense-actions";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";

const METHOD_LABELS = { check: "Check", ach: "ACH", wire: "Wire", card: "Card", cash: "Cash", other: "Other" } as const;

async function ExpenseDetail({ params }: { params: PageProps<"/expenses/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const expense = await prisma.expense.findUnique({
    where: { id },
    include: { vendor: true, category: { include: { parent: true } }, bankAccount: true },
  });
  if (!expense) notFound();
  const category = expense.category.parent ? `${expense.category.parent.name} > ${expense.category.name}` : expense.category.name;
  const detail: [string, React.ReactNode][] = [
    ["Date paid", formatDate(expense.expenseDate)],
    ["Amount", formatUSD(expense.amount)],
    ["Category", category],
    ["Paid from", `${expense.bankAccount.name} (${METHOD_LABELS[expense.method]})`],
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
        <ExpenseActions id={expense.id} status={expense.status} today={todayISO()} />
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
        {detail.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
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
