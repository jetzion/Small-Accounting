import type { BankAccount, JournalSourceType, PrismaClient } from "@/generated/prisma/client";
import { Decimal } from "@/lib/money";
import { ledgerTypeFor } from "./accounts";

/**
 * Balances and history of money accounts. Amounts are signed the way people
 * read them: money held for bank and cash accounts, amount owed for credit
 * cards and loans.
 */

const owedKind = (account: Pick<BankAccount, "kind">) => ledgerTypeFor(account.kind) === "LIABILITY";

/** Change in the readable balance from one ledger line. */
const change = (account: Pick<BankAccount, "kind">, line: { debit: Decimal; credit: Decimal }) =>
  owedKind(account) ? line.credit.minus(line.debit) : line.debit.minus(line.credit);

/** Every money account with its balance as of `asOf` (inclusive). */
export async function accountBalances(db: PrismaClient, asOf: Date) {
  const [accounts, groups] = await Promise.all([
    db.bankAccount.findMany({ orderBy: [{ isActive: "desc" }, { kind: "asc" }, { name: "asc" }] }),
    db.journalEntryLine.groupBy({ by: ["ledgerAccountId"], where: { journalEntry: { date: { lte: asOf } } }, _sum: { debit: true, credit: true } }),
  ]);
  const totals = new Map(groups.map((g) => [g.ledgerAccountId, { debit: g._sum.debit ?? new Decimal(0), credit: g._sum.credit ?? new Decimal(0) }]));
  return accounts.map((a) => ({ ...a, balance: change(a, totals.get(a.ledgerAccountId) ?? { debit: new Decimal(0), credit: new Decimal(0) }) }));
}

export interface HistoryRow {
  entryId: string;
  date: Date;
  memo: string;
  sourceType: JournalSourceType;
  /** Page of the record behind the entry, when it has one. */
  href: string | null;
  /** Positive: money in (or more owed); negative: money out (or less owed). */
  amount: Decimal;
  balance: Decimal;
}

/** Entries on one money account within [from, to], oldest first, with the balance after each. */
export async function accountHistory(db: PrismaClient, bankAccountId: string, range: { from?: Date; to?: Date } = {}) {
  const account = await db.bankAccount.findUniqueOrThrow({ where: { id: bankAccountId } });
  const before = range.from
    ? await db.journalEntryLine.aggregate({
        where: { ledgerAccountId: account.ledgerAccountId, journalEntry: { date: { lt: range.from } } },
        _sum: { debit: true, credit: true },
      })
    : null;
  const opening = before ? change(account, { debit: before._sum.debit ?? new Decimal(0), credit: before._sum.credit ?? new Decimal(0) }) : new Decimal(0);
  const lines = await db.journalEntryLine.findMany({
    where: { ledgerAccountId: account.ledgerAccountId, journalEntry: { date: { gte: range.from, lte: range.to } } },
    include: { journalEntry: true },
    orderBy: [{ journalEntry: { date: "asc" } }, { journalEntry: { createdAt: "asc" } }],
  });
  const links = await sourceLinks(db, lines.map((l) => l.journalEntry));
  let balance = opening;
  const rows: HistoryRow[] = lines.map((l) => {
    const amount = change(account, l);
    balance = balance.plus(amount);
    const e = l.journalEntry;
    return { entryId: e.id, date: e.date, memo: e.memo, sourceType: e.sourceType, href: links.get(e.sourceId) ?? null, amount, balance };
  });
  return { account, opening, rows, closing: balance };
}

/** Page for each entry's source record: the invoice, bill, expense, or manual transaction it belongs to. Keyed by source id. */
export async function sourceLinks(db: PrismaClient, entries: { sourceType: JournalSourceType; sourceId: string }[]) {
  const ids = (type: JournalSourceType) => entries.filter((e) => e.sourceType === type).map((e) => e.sourceId);
  const [customerPayments, customerRefunds, vendorPayments, vendorRefunds] = await Promise.all([
    db.customerPayment.findMany({ where: { id: { in: ids("customer_payment") } }, select: { id: true, invoiceId: true } }),
    db.customerRefund.findMany({ where: { id: { in: ids("customer_refund") } }, select: { id: true, customerPayment: { select: { invoiceId: true } } } }),
    db.vendorPayment.findMany({ where: { id: { in: ids("vendor_payment") } }, select: { id: true, billId: true } }),
    db.vendorRefund.findMany({ where: { id: { in: ids("vendor_refund") } }, select: { id: true, expenseId: true, vendorPayment: { select: { billId: true } } } }),
  ]);
  const links = new Map<string, string>();
  for (const id of ids("expense")) links.set(id, `/expenses/${id}`);
  for (const id of ids("manual_transaction")) links.set(id, `/transactions/${id}`);
  for (const p of customerPayments) links.set(p.id, `/invoices/${p.invoiceId}`);
  for (const r of customerRefunds) links.set(r.id, `/invoices/${r.customerPayment.invoiceId}`);
  for (const p of vendorPayments) links.set(p.id, `/bills/${p.billId}`);
  for (const r of vendorRefunds) links.set(r.id, r.expenseId ? `/expenses/${r.expenseId}` : `/bills/${r.vendorPayment!.billId}`);
  return links;
}
