import type { JournalSourceType, PrismaClient } from "@/generated/prisma/client";
import type { Decimal } from "@/lib/money";
import { METHOD_LABELS } from "@/lib/payment-methods";
import { sourceLinks } from "@/modules/banking/history";

/** One income-account ledger line with the customer, invoice, and payment method behind it. */
export interface IncomeLine {
  date: Date;
  memo: string;
  /** Positive adds to income; refunds and reversals are negative. */
  amount: Decimal;
  account: string;
  customer: string;
  invoice: string;
  method: string;
  href: string | null;
}

interface Payment {
  method: keyof typeof METHOD_LABELS;
  invoice: { number: string | null; customer: { name: string } };
}

/** Income with no customer payment behind it, such as manual other income; the dashboard uses the same name. */
const OTHER = "Other income";

/** The customer payment behind each customer payment or refund, by source id. */
async function paymentsBySource(db: PrismaClient, entries: { sourceType: JournalSourceType; sourceId: string }[]) {
  const ids = (type: JournalSourceType) => entries.filter((e) => e.sourceType === type).map((e) => e.sourceId);
  const payment = { method: true, invoice: { select: { number: true, customer: { select: { name: true } } } } };
  const [payments, refunds] = await Promise.all([
    db.customerPayment.findMany({ where: { id: { in: ids("customer_payment") } }, select: { id: true, ...payment } }),
    db.customerRefund.findMany({ where: { id: { in: ids("customer_refund") } }, select: { id: true, customerPayment: { select: payment } } }),
  ]);
  return new Map<string, Payment>([...payments.map((p): [string, Payment] => [p.id, p]), ...refunds.map((r): [string, Payment] => [r.id, r.customerPayment])]);
}

/** Every income-account line dated within [from, to], oldest first. Their sum is the P&L's total income. */
export async function incomeLines(db: PrismaClient, from: Date, to: Date): Promise<IncomeLine[]> {
  const lines = await db.journalEntryLine.findMany({
    where: { ledgerAccount: { type: "INCOME" }, journalEntry: { date: { gte: from, lte: to } } },
    include: { ledgerAccount: { select: { name: true } }, journalEntry: true },
    orderBy: [{ journalEntry: { date: "asc" } }, { journalEntry: { createdAt: "asc" } }],
  });
  const entries = lines.map((l) => l.journalEntry);
  const [payments, links] = await Promise.all([paymentsBySource(db, entries), sourceLinks(db, entries)]);
  return lines.map((l) => {
    const e = l.journalEntry;
    const p = payments.get(e.sourceId);
    return {
      date: e.date,
      memo: e.memo,
      amount: l.credit.minus(l.debit),
      account: l.ledgerAccount.name,
      customer: p?.invoice.customer.name ?? OTHER,
      invoice: p ? (p.invoice.number ?? "(no number)") : OTHER,
      method: p ? METHOD_LABELS[p.method] : OTHER,
      href: links.get(e.sourceId) ?? null,
    };
  });
}
