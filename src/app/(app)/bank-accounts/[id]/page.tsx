import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BankAccountActions } from "@/components/banking/bank-account-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { ledgerTypeFor } from "@/modules/banking/accounts";
import { accountHistory } from "@/modules/banking/history";
import { KIND_LABELS } from "@/modules/banking/labels";

type Props = PageProps<"/bank-accounts/[id]">;

async function AccountDetail({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  if (!(await prisma.bankAccount.findUnique({ where: { id }, select: { id: true } }))) notFound();
  const query = await searchParams;
  const date = (key: string) => (typeof query[key] === "string" && z.iso.date().safeParse(query[key]).success ? (query[key] as string) : "");
  const [from, to] = [date("from"), date("to")];
  const { account, opening, rows, closing } = await accountHistory(prisma, id, { from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined });
  const owed = ledgerTypeFor(account.kind) === "LIABILITY";
  const labels = owed ? { up: "Charged or borrowed", down: "Paid down", balance: "Owed" } : { up: "Money in", down: "Money out", balance: "Balance" };

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">
            {account.name}
            {!account.isActive && <span className="ml-3 text-sm font-normal text-muted-foreground">(inactive)</span>}
          </h1>
          <p className="text-muted-foreground">
            {KIND_LABELS[account.kind]}
            {account.institution && ` - ${account.institution}`}
          </p>
          {account.description && <p className="text-sm">{account.description}</p>}
        </div>
        <BankAccountActions id={account.id} isActive={account.isActive} />
      </div>

      <form className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="from">From</Label>
          <Input id="from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="to">To</Label>
          <Input id="to" name="to" type="date" defaultValue={to} />
        </div>
        <Button type="submit" variant="outline">
          Show
        </Button>
        {(from || to) && (
          <Link href={`/bank-accounts/${id}`} className="text-sm text-muted-foreground underline">
            All dates
          </Link>
        )}
      </form>

      <table className="w-full text-sm">
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className="py-2 font-medium">Date</th>
            <th className="py-2 font-medium">Description</th>
            <th className="py-2 text-right font-medium">{labels.up}</th>
            <th className="py-2 text-right font-medium">{labels.down}</th>
            <th className="py-2 text-right font-medium">{labels.balance}</th>
          </tr>
        </thead>
        <tbody>
          {from && (
            <tr className="border-b text-muted-foreground">
              <td className="py-2">{formatDate(new Date(from))}</td>
              <td className="py-2">{owed ? "Owed" : "Balance"} at start</td>
              <td />
              <td />
              <td className="py-2 text-right tabular-nums">{formatUSD(opening)}</td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={`${r.entryId}-${i}`} className="border-b">
              <td className="py-2 whitespace-nowrap">{formatDate(r.date)}</td>
              <td className="py-2">
                {r.href ? (
                  <Link href={r.href} className="hover:underline">
                    {r.memo}
                  </Link>
                ) : (
                  r.memo
                )}
              </td>
              <td className="py-2 text-right tabular-nums">{r.amount.greaterThan(0) ? formatUSD(r.amount) : ""}</td>
              <td className="py-2 text-right tabular-nums">{r.amount.isNegative() ? formatUSD(r.amount.abs()) : ""}</td>
              <td className="py-2 text-right tabular-nums">{formatUSD(r.balance)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="py-2 text-muted-foreground">
                No entries in this period.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} className="py-2 font-medium">
              {labels.balance} {to ? `on ${formatDate(new Date(to))}` : "now"}
            </td>
            <td className="py-2 text-right font-medium tabular-nums">{formatUSD(closing)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function BankAccountPage({ params, searchParams }: Props) {
  return (
    <Suspense>
      <AccountDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
