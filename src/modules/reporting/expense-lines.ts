import type { JournalSourceType, PrismaClient } from "@/generated/prisma/client";
import type { Decimal } from "@/lib/money";
import { accountIdByKey } from "@/modules/accounting/chart";
import { sourceLinks } from "@/modules/banking/history";
import { PAID_BY_OWNER_LABEL } from "@/modules/purchases/paid-by-owner";

/** One expense-account ledger line with who was paid, from which account, and for which category. */
export interface ExpenseLine {
  date: Date;
  memo: string;
  /** Positive adds to expenses; refunds and reversals are negative. */
  amount: Decimal;
  category: string;
  vendor: string;
  paidFrom: string;
  href: string | null;
}

const NONE = { category: "Uncategorized", vendor: "No vendor", paidFrom: "No money account" };

/** Vendor name per source id, for expenses, bill payments, and vendor refunds. */
async function vendorNames(db: PrismaClient, entries: { sourceType: JournalSourceType; sourceId: string }[]) {
  const ids = (type: JournalSourceType) => entries.filter((e) => e.sourceType === type).map((e) => e.sourceId);
  const bill = { select: { bill: { select: { vendor: { select: { name: true } } } } } };
  const [expenses, payments, refunds] = await Promise.all([
    db.expense.findMany({ where: { id: { in: ids("expense") } }, select: { id: true, vendor: { select: { name: true } } } }),
    db.vendorPayment.findMany({ where: { id: { in: ids("vendor_payment") } }, select: { id: true, ...bill.select } }),
    db.vendorRefund.findMany({ where: { id: { in: ids("vendor_refund") } }, select: { id: true, expense: { select: { vendor: { select: { name: true } } } }, vendorPayment: bill } }),
  ]);
  const names = new Map<string, string>();
  for (const e of expenses) if (e.vendor) names.set(e.id, e.vendor.name);
  for (const p of payments) names.set(p.id, p.bill.vendor.name);
  for (const r of refunds) {
    const name = r.expense ? r.expense.vendor?.name : r.vendorPayment?.bill.vendor.name;
    if (name) names.set(r.id, name);
  }
  return names;
}

/** Every expense-account line dated within [from, to], oldest first. Their sum is the P&L's total expenses. */
export async function expenseLines(db: PrismaClient, from: Date, to: Date): Promise<ExpenseLine[]> {
  const lines = await db.journalEntryLine.findMany({
    where: { ledgerAccount: { type: "EXPENSE" }, journalEntry: { date: { gte: from, lte: to } } },
    include: {
      category: { select: { name: true, parent: { select: { name: true } } } },
      journalEntry: { include: { lines: { select: { ledgerAccountId: true, debit: true, credit: true } } } },
    },
    orderBy: [{ journalEntry: { date: "asc" } }, { journalEntry: { createdAt: "asc" } }],
  });
  const entries = lines.map((l) => l.journalEntry);
  const ledgerIds = [...new Set(entries.flatMap((e) => e.lines.map((x) => x.ledgerAccountId)))];
  const [vendors, links, banks, ownerContributions] = await Promise.all([
    vendorNames(db, entries),
    sourceLinks(db, entries),
    db.bankAccount.findMany({ where: { ledgerAccountId: { in: ledgerIds } }, select: { name: true, ledgerAccountId: true } }),
    accountIdByKey(db, "owner_contributions"),
  ]);
  // An expense the owner paid personally credits Owner Contributions instead of a money account.
  const bankByLedger = new Map([[ownerContributions, PAID_BY_OWNER_LABEL], ...banks.map((b) => [b.ledgerAccountId, b.name] as const)]);
  return lines.map((l) => {
    const e = l.journalEntry;
    // The money line on the other side: credited for a purchase, debited for a refund or reversal.
    const refund = l.credit.gt(l.debit);
    const paidFrom = e.lines.filter((x) => (refund ? x.debit : x.credit).gt(0)).map((x) => bankByLedger.get(x.ledgerAccountId)).find(Boolean);
    return {
      date: e.date,
      memo: e.memo,
      amount: l.debit.minus(l.credit),
      category: l.category ? (l.category.parent ? `${l.category.parent.name} > ${l.category.name}` : l.category.name) : NONE.category,
      vendor: vendors.get(e.sourceId) ?? NONE.vendor,
      paidFrom: paidFrom ?? NONE.paidFrom,
      href: links.get(e.sourceId) ?? null,
    };
  });
}
