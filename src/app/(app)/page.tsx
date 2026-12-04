import Link from "next/link";
import { Suspense } from "react";
import { MonthlyChart } from "@/components/dashboard/monthly-chart";
import { AmountList, Metric, Panel } from "@/components/dashboard/parts";
import { PeriodPicker } from "@/components/reports/period-picker";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, today as todayDate, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD, sum } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { amountPaid } from "@/modules/accounting/paid";
import { accountBalances } from "@/modules/banking/history";
import { payables, receivables } from "@/modules/reporting/aging";
import { expensesByCategory, incomeByCustomer, monthlyTotals, recentEntries } from "@/modules/reporting/dashboard";
import { periodQuery, readPeriod } from "@/modules/reporting/periods";
import { profitAndLoss } from "@/modules/reporting/reports";
import { invoiceStatus } from "@/modules/sales/invoice-math";
import { reportYears } from "./reports/report-years";

const CASH_KINDS = ["checking", "savings", "cash"];
const TOP = 8;

async function Dashboard({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await requireSession();
  const today = todayDate();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, typeof v === "string" ? v : undefined]));
  const period = readPeriod(query, today);
  const { from, to } = period;
  const [pl, months, customers, ar, ap, balances, recent, invoices, years] = await Promise.all([
    profitAndLoss(prisma, from, to),
    monthlyTotals(prisma, from, to),
    incomeByCustomer(prisma, from, to),
    receivables(prisma, today),
    payables(prisma, today),
    accountBalances(prisma, today),
    recentEntries(prisma, 8),
    prisma.invoice.findMany({ include: { customer: { select: { name: true } }, payments: { include: { refunds: true } } }, orderBy: { createdAt: "desc" }, take: 5 }),
    reportYears(today, period.year),
  ]);
  const pq = new URLSearchParams(periodQuery(period));
  const plHref = `/reports/profit-and-loss?${pq}`;
  const cash = balances.filter((a) => a.isActive && CASH_KINDS.includes(a.kind));
  const overdue = ar.items.filter((i) => i.bucket !== "current");

  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PeriodPicker values={{ kind: period.kind, year: period.year, quarter: period.quarter, month: period.month, from: toISODate(from), to: toISODate(to) }} years={years} />
        <p className="text-sm text-muted-foreground">
          Showing {period.label}. Balances and open items are as of today, {formatDate(today)}.
        </p>
      </div>

      {overdue.length > 0 && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
          <p className="font-semibold text-destructive">
            {overdue.length} overdue {overdue.length === 1 ? "invoice" : "invoices"}, {formatUSD(ar.overdue)} in total
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {overdue.slice(0, 5).map((i) => (
              <li key={i.id}>
                <Link href={`/invoices/${i.id}`} className="hover:underline">
                  {i.number} - {i.partyName}: {formatUSD(i.balance)}, {i.daysPastDue} {i.daysPastDue === 1 ? "day" : "days"} overdue
                </Link>
              </li>
            ))}
          </ul>
          {overdue.length > 5 && (
            <Link href="/reports/receivables?overdue=1" className="text-sm underline">
              See all overdue invoices
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Income" value={pl.totalIncome} href={plHref} note={period.label} />
        <Metric label="Expenses" value={pl.totalExpenses} href={plHref} note={period.label} />
        <Metric label="Net income" value={pl.netIncome} href={plHref} note={period.label} danger={pl.netIncome.isNegative()} />
        <Metric label="Unpaid invoices" value={ar.total} href="/reports/receivables" note={`${ar.items.length} open, ${formatUSD(ar.overdue)} overdue`} />
        <Metric label="Unpaid bills" value={ap.total} href="/reports/payables" note={`${ap.items.length} open, ${formatUSD(ap.overdue)} overdue`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Panel title="Income vs expenses by month" href={plHref} linkLabel="Profit & Loss">
            <MonthlyChart months={months} />
          </Panel>
        </div>
        <Panel title="Cash and bank" href="/bank-accounts" linkLabel="All accounts">
          <AmountList
            rows={[
              ...cash.map((a) => ({ key: a.id, name: a.name, amount: a.balance, href: `/bank-accounts/${a.id}`, danger: a.balance.isNegative() })),
              ...(cash.length > 1 ? [{ key: "total", name: <span className="font-medium">Total</span>, amount: sum(cash.map((a) => a.balance)) }] : []),
            ]}
            empty="No bank or cash accounts yet."
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Expenses by category" href={plHref} linkLabel="Profit & Loss">
          <AmountList
            rows={expensesByCategory(pl)
              .slice(0, TOP)
              .map((c) => ({
                key: `${c.accountId}-${c.categoryId}`,
                name: c.name,
                amount: c.amount,
                href: `/reports/profit-and-loss/entries?${new URLSearchParams({ ...periodQuery(period), account: c.accountId, category: c.categoryId ?? "none" })}`,
              }))}
            empty="No expenses in this period."
          />
        </Panel>
        <Panel title="Income by customer" href="/customers" linkLabel="Customers">
          <AmountList
            rows={customers.slice(0, TOP).map((c) => ({ key: c.customerId ?? "other", name: c.name, amount: c.amount, href: c.customerId ? `/customers/${c.customerId}` : undefined }))}
            empty="No income in this period."
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent transactions">
          <AmountList
            rows={recent.map((e) => ({
              key: e.id,
              name: (
                <>
                  <span className="text-muted-foreground">{formatDate(e.date)}</span> {e.memo}
                </>
              ),
              amount: e.amount,
              href: e.href ?? undefined,
            }))}
            empty="Nothing recorded yet."
          />
        </Panel>
        <Panel title="Recent invoices" href="/invoices">
          {invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          ) : (
            <ul className="flex flex-col divide-y text-sm">
              {invoices.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between gap-4 py-1.5">
                  <Link href={`/invoices/${inv.id}`} className="min-w-0 truncate hover:underline">
                    {inv.number ?? "Draft"} - {inv.customer.name}
                  </Link>
                  <span className="flex items-center gap-2">
                    <StatusBadge status={invoiceStatus(inv, amountPaid(inv), today)} />
                    <span className="tabular-nums">{formatUSD(inv.total)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <Suspense>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
