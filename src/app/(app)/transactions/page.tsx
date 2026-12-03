import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { TRANSACTION_LABELS } from "@/modules/banking/labels";
import { listManualTransactions } from "@/modules/banking/transactions";

type TxnType = keyof typeof TRANSACTION_LABELS;

async function Transactions({ searchParams }: { searchParams: PageProps<"/transactions">["searchParams"] }) {
  await requireSession();
  const params = await searchParams;
  const text = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : "");
  const date = (key: string) => (z.iso.date().safeParse(text(key)).success ? text(key) : "");
  const [from, to] = [date("from"), date("to")];
  const type = text("type") in TRANSACTION_LABELS ? (text("type") as TxnType) : undefined;
  const txns = await listManualTransactions(prisma, { from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined, type });

  return (
    <>
      <form className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-type">Type</Label>
          <select id="f-type" name="type" defaultValue={type ?? ""} className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm">
            <option value="">All</option>
            {Object.entries(TRANSACTION_LABELS).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-from">From</Label>
          <Input id="f-from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="f-to">To</Label>
          <Input id="f-to" name="to" type="date" defaultValue={to} />
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
        {(from || to || type) && (
          <Link href="/transactions" className="text-sm text-muted-foreground underline">
            Clear
          </Link>
        )}
      </form>
      {txns.length === 0 ? (
        <p className="text-muted-foreground">{from || to || type ? "No transactions match." : "No transactions yet."}</p>
      ) : (
        <table className="w-full max-w-5xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Type</th>
              <th className="py-2 font-medium">From</th>
              <th className="py-2 font-medium">To</th>
              <th className="py-2 font-medium">Memo</th>
              <th className="py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {txns.map((t) => (
              <tr key={t.id} className={t.voidedAt ? "border-b text-muted-foreground" : "border-b"}>
                <td className="py-2 whitespace-nowrap">{formatDate(t.txnDate)}</td>
                <td className="py-2">
                  <Link href={`/transactions/${t.id}`} className="font-medium hover:underline">
                    {TRANSACTION_LABELS[t.type]}
                  </Link>
                  {t.voidedAt && <span className="ml-2 text-xs">(void)</span>}
                </td>
                <td className="py-2">{t.fromBankAccount?.name}</td>
                <td className="py-2">{t.toBankAccount?.name}</td>
                <td className="py-2">{t.memo}</td>
                <td className={t.voidedAt ? "py-2 text-right tabular-nums line-through" : "py-2 text-right tabular-nums"}>{formatUSD(t.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-5xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <Link href="/transactions/new" className={buttonVariants()}>
          New transaction
        </Link>
      </div>
      <Suspense>
        <Transactions searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
