import Link from "next/link";
import { Suspense } from "react";
import { PeriodPicker } from "@/components/reports/period-picker";
import { today as todayDate, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, type Decimal } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { periodQuery, readPeriod, type Period } from "@/modules/reporting/periods";
import { profitAndLoss } from "@/modules/reporting/reports";
import { reportYears } from "../report-years";

type Query = Record<string, string | undefined>;

/** Link to the entries behind one figure, keeping the period. */
const entriesHref = (period: Period, account: string, category?: string | null) =>
  `/reports/profit-and-loss/entries?${new URLSearchParams({ ...periodQuery(period), account, ...(category !== undefined ? { category: category ?? "none" } : {}) })}`;

function Amount({ value, href }: { value: Decimal; href: string }) {
  return (
    <Link href={href} className="tabular-nums hover:underline">
      {formatUSD(value)}
    </Link>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/reports/profit-and-loss">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined])) as Query;
  const period = readPeriod(query, today);
  const [pl, years] = await Promise.all([profitAndLoss(prisma, period.from, period.to), reportYears(today, period.year)]);
  const quick = (label: string, q: Query) => (
    <Link key={label} href={`/reports/profit-and-loss?${new URLSearchParams(periodQuery(readPeriod(q, today)))}`} className="underline">
      {label}
    </Link>
  );
  const year = `${today.getUTCFullYear()}`;
  const section = "py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PeriodPicker
        values={{ kind: period.kind, year: period.year, quarter: period.quarter, month: period.month, from: toISODate(period.from), to: toISODate(period.to) }}
        years={years}
      />
      <p className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        {quick("This year", { period: "year" })}
        {quick("Last year", { period: "year", year: `${today.getUTCFullYear() - 1}` })}
        {quick("This quarter", { period: "quarter" })}
        {quick("This month", { period: "month" })}
        {quick("Year to date", { period: "custom", from: `${year}-01-01`, to: toISODate(today) })}
      </p>

      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Profit &amp; Loss (cash basis)</h2>
          <p className="text-sm text-muted-foreground">{period.label}</p>
        </div>
        <a href={`/reports/profit-and-loss/export?${new URLSearchParams(periodQuery(period))}`} className="text-sm underline">
          Download CSV
        </a>
      </div>

      <table className="w-full text-sm">
        <tbody>
          <tr>
            <td colSpan={2} className={section}>
              Income
            </td>
          </tr>
          {pl.income.map((r) => (
            <tr key={r.accountId} className="border-b">
              <td className="py-2 pl-2">{r.name}</td>
              <td className="py-2 text-right">
                <Amount value={r.amount} href={entriesHref(period, r.accountId)} />
              </td>
            </tr>
          ))}
          {pl.income.length === 0 && (
            <tr className="border-b">
              <td colSpan={2} className="py-2 pl-2 text-muted-foreground">
                No income in this period.
              </td>
            </tr>
          )}
          <tr className="font-medium">
            <td className="py-2">Total income</td>
            <td className="py-2 text-right tabular-nums">{formatUSD(pl.totalIncome)}</td>
          </tr>

          <tr>
            <td colSpan={2} className={section}>
              Expenses
            </td>
          </tr>
          {pl.expenses.map((r) => (
            <ExpenseRows key={r.accountId} row={r} period={period} />
          ))}
          {pl.expenses.length === 0 && (
            <tr className="border-b">
              <td colSpan={2} className="py-2 pl-2 text-muted-foreground">
                No expenses in this period.
              </td>
            </tr>
          )}
          <tr className="font-medium">
            <td className="py-2">Total expenses</td>
            <td className="py-2 text-right tabular-nums">{formatUSD(pl.totalExpenses)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t-2 text-base font-semibold">
            <td className="py-3">Net income</td>
            <td className={pl.netIncome.isNegative() ? "py-3 text-right tabular-nums text-destructive" : "py-3 text-right tabular-nums"}>{formatUSD(pl.netIncome)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="text-xs text-muted-foreground">
        Cash basis: income when payments are received, expenses when paid. Transfers, loans, card payments, and owner money in or out are not income or expenses.
      </p>
    </div>
  );
}

function ExpenseRows({ row, period }: { row: Awaited<ReturnType<typeof profitAndLoss>>["expenses"][number]; period: Period }) {
  return (
    <>
      <tr className="border-b">
        <td className="py-2 pl-2 font-medium">{row.name}</td>
        <td className="py-2 text-right font-medium">
          <Amount value={row.amount} href={entriesHref(period, row.accountId)} />
        </td>
      </tr>
      {row.categories.map((c) => (
        <tr key={c.categoryId ?? "none"} className="border-b text-muted-foreground">
          <td className="py-1.5 pl-8">{c.name}</td>
          <td className="py-1.5 text-right">
            <Amount value={c.amount} href={entriesHref(period, row.accountId, c.categoryId)} />
          </td>
        </tr>
      ))}
    </>
  );
}

export default function ProfitAndLossPage({ searchParams }: PageProps<"/reports/profit-and-loss">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Profit &amp; Loss</h1>
      <Suspense>
        <Report searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
