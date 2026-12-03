import type { PrismaClient } from "@/generated/prisma/client";
import { Decimal, sum } from "@/lib/money";
import { sourceLinks } from "@/modules/banking/history";
import { profitAndLoss, type ProfitAndLoss } from "./reports";

/** Dashboard figures, built on the same ledger lines and P&L logic as the reports. */

export interface MonthTotals {
  /** First day of the month. */
  month: Date;
  income: Decimal;
  expenses: Decimal;
  net: Decimal;
}

/** P&L totals for each calendar month overlapping [from, to], each clipped to the range. */
export function monthlyTotals(db: PrismaClient, from: Date, to: Date): Promise<MonthTotals[]> {
  const months: [Date, Date, Date][] = [];
  for (let m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); m <= to; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const end = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0));
    months.push([m, m < from ? from : m, end > to ? to : end]);
  }
  return Promise.all(
    months.map(async ([month, start, end]) => {
      const pl = await profitAndLoss(db, start, end);
      return { month, income: pl.totalIncome, expenses: pl.totalExpenses, net: pl.netIncome };
    }),
  );
}

export interface CategoryTotal {
  /** Expense account and category (null: no category), for a link to the entries. */
  accountId: string;
  categoryId: string | null;
  name: string;
  amount: Decimal;
}

/** Every expense category in the P&L, largest first. Lines with no category are named after their account. */
export function expensesByCategory(pl: ProfitAndLoss): CategoryTotal[] {
  return pl.expenses
    .flatMap((a) => a.categories.map((c) => ({ accountId: a.accountId, categoryId: c.categoryId, name: c.categoryId ? c.name : `${a.name} (no category)`, amount: c.amount })))
    .sort((a, b) => b.amount.comparedTo(a.amount));
}

export interface CustomerIncome {
  /** null: income not from a customer payment (e.g. other income). */
  customerId: string | null;
  name: string;
  amount: Decimal;
}

/**
 * Income within [from, to] by customer, largest first: customer payments net
 * of refunds and voids. The rest of the income is one "Other income" row, so
 * the rows add up to the P&L's total income.
 */
export async function incomeByCustomer(db: PrismaClient, from: Date, to: Date): Promise<CustomerIncome[]> {
  const lines = await db.journalEntryLine.findMany({
    where: { ledgerAccount: { type: "INCOME" }, journalEntry: { date: { gte: from, lte: to } } },
    select: { debit: true, credit: true, journalEntry: { select: { sourceType: true, sourceId: true } } },
  });
  const ids = (type: string) => lines.filter((l) => l.journalEntry.sourceType === type).map((l) => l.journalEntry.sourceId);
  const customer = { select: { id: true, name: true } } as const;
  const [payments, refunds] = await Promise.all([
    db.customerPayment.findMany({ where: { id: { in: ids("customer_payment") } }, select: { id: true, invoice: { select: { customer } } } }),
    db.customerRefund.findMany({ where: { id: { in: ids("customer_refund") } }, select: { id: true, customerPayment: { select: { invoice: { select: { customer } } } } } }),
  ]);
  const bySource = new Map<string, { id: string; name: string }>([
    ...payments.map((p) => [p.id, p.invoice.customer] as const),
    ...refunds.map((r) => [r.id, r.customerPayment.invoice.customer] as const),
  ]);

  const totals = new Map<string | null, CustomerIncome>();
  for (const l of lines) {
    const c = bySource.get(l.journalEntry.sourceId);
    const key = c?.id ?? null;
    const row = totals.get(key) ?? { customerId: key, name: c?.name ?? "Other income", amount: new Decimal(0) };
    totals.set(key, { ...row, amount: row.amount.plus(l.credit.minus(l.debit)) });
  }
  return [...totals.values()].filter((r) => !r.amount.isZero()).sort((a, b) => b.amount.comparedTo(a.amount));
}

export interface RecentEntry {
  id: string;
  date: Date;
  memo: string;
  /** Total debits: the amount the entry moved. */
  amount: Decimal;
  href: string | null;
}

/** The latest journal entries, newest first, with links to their records. */
export async function recentEntries(db: PrismaClient, limit: number): Promise<RecentEntry[]> {
  const entries = await db.journalEntry.findMany({ include: { lines: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: limit });
  const links = await sourceLinks(db, entries);
  return entries.map((e) => ({ id: e.id, date: e.date, memo: e.memo, amount: sum(e.lines.map((l) => l.debit)), href: links.get(e.sourceId) ?? null }));
}
