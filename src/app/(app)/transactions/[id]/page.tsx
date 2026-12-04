import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { voidManualTransactionAction } from "@/app/(app)/transactions/actions";
import { VoidForm } from "@/components/payments/payment-forms";
import { AttachedReceipts } from "@/components/receipts/attached-receipts";
import { formatDate, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { TRANSACTION_LABELS } from "@/modules/banking/labels";

async function TransactionDetail({ params }: { params: PageProps<"/transactions/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const t = await prisma.manualTransaction.findUnique({ where: { id }, include: { fromBankAccount: true, toBankAccount: true, receipts: { orderBy: { createdAt: "asc" } } } });
  if (!t) notFound();
  const account = (a: { id: string; name: string } | null) =>
    a && (
      <Link href={`/bank-accounts/${a.id}`} className="hover:underline">
        {a.name}
      </Link>
    );
  const rows: [string, React.ReactNode][] = [
    ["Date", formatDate(t.txnDate)],
    ["Amount", formatUSD(t.amount)],
  ];
  if (t.type === "loan_payment") rows.push(["Principal", formatUSD(t.amount.minus(t.interestAmount))], ["Interest", formatUSD(t.interestAmount)]);
  if (t.fromBankAccount) rows.push(["From", account(t.fromBankAccount)]);
  if (t.toBankAccount) rows.push(["To", account(t.toBankAccount)]);
  if (t.memo) rows.push(["Memo", t.memo]);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">
        {TRANSACTION_LABELS[t.type]}
        {t.voidedAt && <span className="ml-3 text-sm font-normal text-destructive">Void</span>}
      </h1>
      <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {t.voidedAt ? (
        <p className="text-sm text-destructive">Voided: {t.voidReason}</p>
      ) : t.type === "opening_balance_correction" ? (
        <p className="text-sm text-muted-foreground">
          To change it, correct the opening balance again on{" "}
          <Link href={`/bank-accounts/${t.toBankAccountId ?? t.fromBankAccountId}/edit`} className="underline">
            its bank account
          </Link>
          .
        </p>
      ) : (
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium">Void this transaction</summary>
          <div className="pt-4">
            <VoidForm action={voidManualTransactionAction.bind(null, t.id)} today={todayISO()} label="Void transaction" />
          </div>
        </details>
      )}
      <AttachedReceipts receipts={t.receipts} target={`transaction:${t.id}`} canUpload={!t.voidedAt} />
    </div>
  );
}

export default function TransactionPage({ params }: PageProps<"/transactions/[id]">) {
  return (
    <Suspense>
      <TransactionDetail params={params} />
    </Suspense>
  );
}
