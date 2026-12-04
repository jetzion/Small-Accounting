import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { ExportLinks } from "@/components/reports/export-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, today as todayDate, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, sum, type Decimal } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { BALANCE_GROUPS, balanceSheet, type BalanceGroup, type BalanceRow, type ReportRow } from "@/modules/reporting/reports";

const utc = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, day));

function Line({ name, amount, href, indent = true }: { name: string; amount: Decimal; href?: string; indent?: boolean }) {
  return (
    <tr className="border-b">
      <td className={indent ? "py-1.5 pl-6" : "py-1.5"}>{name}</td>
      <td className="py-1.5 text-right tabular-nums">
        {href ? (
          <Link href={href} className="hover:underline">
            {formatUSD(amount)}
          </Link>
        ) : (
          formatUSD(amount)
        )}
      </td>
    </tr>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={2} className="pt-5 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

function Total({ name, amount }: { name: string; amount: Decimal }) {
  return (
    <tr className="font-medium">
      <td className="py-2">{name}</td>
      <td className="py-2 text-right tabular-nums">{formatUSD(amount)}</td>
    </tr>
  );
}

/** Rows in their groups, each group with a subtotal; money accounts link to their history up to `asOf`. */
function Groups({ rows, groups, asOf }: { rows: BalanceRow[]; groups: BalanceGroup[]; asOf: string }) {
  return groups.map((g) => {
    const inGroup = rows.filter((r) => r.group === g);
    if (inGroup.length === 0) return null;
    return (
      <GroupRows key={g} label={BALANCE_GROUPS[g]} rows={inGroup} href={(r) => (r.bankAccountId ? `/bank-accounts/${r.bankAccountId}?to=${asOf}` : undefined)} />
    );
  });
}

function GroupRows({ label, rows, href }: { label: string; rows: BalanceRow[]; href: (r: BalanceRow) => string | undefined }) {
  return (
    <>
      <tr>
        <td colSpan={2} className="pt-2 pb-1 font-medium">
          {label}
        </td>
      </tr>
      {rows.map((r) => (
        <Line key={r.accountId} name={r.name} amount={r.amount} href={href(r)} />
      ))}
      <tr className="text-muted-foreground">
        <td className="py-1.5 pl-6">Total {label.toLowerCase()}</td>
        <td className="py-1.5 text-right tabular-nums">{formatUSD(sum(rows.map((r) => r.amount)))}</td>
      </tr>
    </>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/reports/balance-sheet">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const { asOf: raw } = await searchParams;
  const asOf = typeof raw === "string" && z.iso.date().safeParse(raw).success ? new Date(raw) : today;
  const iso = toISODate(asOf);
  const bs = await balanceSheet(prisma, asOf);
  const totalLiabilitiesAndEquity = bs.totalLiabilities.plus(bs.totalEquity);
  const difference = bs.totalAssets.minus(totalLiabilitiesAndEquity);
  const yearStart = `${asOf.getUTCFullYear()}-01-01`;
  const quick = (label: string, date: Date) => (
    <Link key={label} href={`/reports/balance-sheet?asOf=${toISODate(date)}`} className="underline">
      {label}
    </Link>
  );

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <form className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="asOf">As of</Label>
          <Input id="asOf" name="asOf" type="date" defaultValue={iso} />
        </div>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>
      <p className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        {quick("Today", today)}
        {quick("End of last month", utc(today.getUTCFullYear(), today.getUTCMonth(), 0))}
        {quick("End of last year", utc(today.getUTCFullYear() - 1, 11, 31))}
      </p>

      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Balance Sheet (Cash Basis)</h2>
          <p className="text-sm text-muted-foreground">As of {formatDate(asOf)}</p>
        </div>
        <ExportLinks path="/reports/balance-sheet/export" query={{ asOf: iso }} />
      </div>

      <table className="w-full text-sm">
        <tbody>
          <Heading>Assets</Heading>
          <Groups rows={bs.assets} groups={["cash", "other_assets"]} asOf={iso} />
          <Total name="Total assets" amount={bs.totalAssets} />

          <Heading>Liabilities</Heading>
          <Groups rows={bs.liabilities} groups={["credit_cards", "loans_other"]} asOf={iso} />
          <Total name="Total liabilities" amount={bs.totalLiabilities} />

          <Heading>Equity</Heading>
          {bs.equity.map((r: ReportRow) => (
            <Line key={r.accountId} name={r.name} amount={r.amount} />
          ))}
          <Line name="Retained earnings (prior years)" amount={bs.retainedEarnings} />
          <Line
            name={`Net income, ${asOf.getUTCFullYear()} to date`}
            amount={bs.currentYearNetIncome}
            href={`/reports/profit-and-loss?period=custom&from=${yearStart}&to=${iso}`}
          />
          <Total name="Total equity" amount={bs.totalEquity} />
        </tbody>
        <tfoot>
          <tr className="border-t-2 text-base font-semibold">
            <td className="py-3">Total liabilities and equity</td>
            <td className="py-3 text-right tabular-nums">{formatUSD(totalLiabilitiesAndEquity)}</td>
          </tr>
        </tfoot>
      </table>
      {difference.isZero() ? (
        <p className="text-sm text-muted-foreground">Balanced: total assets equal total liabilities and equity.</p>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          Out of balance by {formatUSD(difference)}. This should never happen; please report it.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Cash basis: unpaid invoices and bills are not included; see the receivables and payables schedules.
      </p>
    </div>
  );
}

export default function BalanceSheetPage({ searchParams }: PageProps<"/reports/balance-sheet">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Balance Sheet</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
