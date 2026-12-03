import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, sum } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { accountEntries } from "@/modules/reporting/drilldown";
import { periodQuery, readPeriod } from "@/modules/reporting/periods";

type Props = PageProps<"/reports/profit-and-loss/entries">;

async function Entries({ searchParams }: { searchParams: Props["searchParams"] }) {
  await requireSession();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const account = z.uuid().safeParse(query.account);
  if (!account.success) notFound();
  const category = query.category === "none" ? null : query.category;
  if (category && !z.uuid().safeParse(category).success) notFound();
  const ledger = await prisma.ledgerAccount.findUnique({ where: { id: account.data } });
  if (!ledger || (ledger.type !== "INCOME" && ledger.type !== "EXPENSE")) notFound();

  const period = readPeriod(query, today());
  const { rows } = await accountEntries(prisma, { ledgerAccountId: ledger.id, from: period.from, to: period.to, categoryId: category });
  const categoryName =
    category === null
      ? "Uncategorized"
      : category && (await prisma.expenseCategory.findUnique({ where: { id: category }, include: { parent: true } }).then((c) => c && (c.parent ? `${c.parent.name} > ${c.name}` : c.name)));

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/reports/profit-and-loss?${new URLSearchParams(periodQuery(period))}`} className="text-sm text-muted-foreground underline">
          Back to Profit &amp; Loss
        </Link>
        <h1 className="text-2xl font-semibold">
          {ledger.code} {ledger.name}
          {categoryName && <span className="text-muted-foreground"> / {categoryName}</span>}
        </h1>
        <p className="text-sm text-muted-foreground">{period.label}</p>
      </div>
      <table className="w-full text-sm">
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className="py-2 font-medium">Date</th>
            <th className="py-2 font-medium">Description</th>
            <th className="py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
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
              <td className="py-2 text-right tabular-nums">{formatUSD(r.amount)}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="py-2 text-muted-foreground">
                No entries in this period.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td colSpan={2} className="py-2">
              Total
            </td>
            <td className="py-2 text-right tabular-nums">{formatUSD(sum(rows.map((r) => r.amount)))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function EntriesPage({ searchParams }: Props) {
  return (
    <Suspense>
      <Entries searchParams={searchParams} />
    </Suspense>
  );
}
