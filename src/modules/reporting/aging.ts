import type { PrismaClient } from "@/generated/prisma/client";
import { Decimal, sum } from "@/lib/money";
import { amountPaid } from "@/modules/accounting/paid";

/** Receivables and payables schedules: open invoices and bills, aged by days past due. */

export const BUCKETS = ["current", "1-30", "31-60", "61-90", "90+"] as const;
export type Bucket = (typeof BUCKETS)[number];
export const BUCKET_LABELS: Record<Bucket, string> = { current: "Current", "1-30": "1-30 days", "31-60": "31-60 days", "61-90": "61-90 days", "90+": "Over 90 days" };

export interface OpenItem {
  id: string;
  /** Invoice number, or the vendor's bill number; null when the bill has none. */
  number: string | null;
  partyId: string;
  partyName: string;
  date: Date;
  dueDate: Date;
  total: Decimal;
  paid: Decimal;
  balance: Decimal;
  /** 0 when not yet due. */
  daysPastDue: number;
  bucket: Bucket;
}

export interface PartyBalance {
  partyId: string;
  name: string;
  buckets: Record<Bucket, Decimal>;
  total: Decimal;
}

export interface AgingSchedule {
  /** Most overdue first. */
  items: OpenItem[];
  /** By name. */
  parties: PartyBalance[];
  totals: Record<Bucket, Decimal>;
  total: Decimal;
  overdue: Decimal;
}

const DAY = 86_400_000;

/** Whole days `dueDate` is past `today` (both UTC midnight); 0 when due today or later. */
export const daysPastDue = (dueDate: Date, today: Date) => Math.max(0, Math.round((today.getTime() - dueDate.getTime()) / DAY));

export function bucketFor(days: number): Bucket {
  if (days === 0) return "current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

const zeros = () => Object.fromEntries(BUCKETS.map((b) => [b, new Decimal(0)])) as Record<Bucket, Decimal>;

type Doc = Omit<OpenItem, "paid" | "balance" | "daysPastDue" | "bucket"> & Parameters<typeof amountPaid>[0];

/** Open items (balance above zero) with their aging, and totals per party and bucket. */
export function agingSchedule(docs: Doc[], today: Date): AgingSchedule {
  const items: OpenItem[] = docs
    .map(({ priorPaid, payments, ...d }) => {
      const paid = amountPaid({ priorPaid, payments });
      const days = daysPastDue(d.dueDate, today);
      return { ...d, paid, balance: d.total.minus(paid), daysPastDue: days, bucket: bucketFor(days) };
    })
    .filter((i) => i.balance.greaterThan(0))
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || a.partyName.localeCompare(b.partyName));

  const byParty = new Map<string, PartyBalance>();
  const totals = zeros();
  for (const i of items) {
    const party = byParty.get(i.partyId) ?? { partyId: i.partyId, name: i.partyName, buckets: zeros(), total: new Decimal(0) };
    party.buckets[i.bucket] = party.buckets[i.bucket].plus(i.balance);
    party.total = party.total.plus(i.balance);
    byParty.set(i.partyId, party);
    totals[i.bucket] = totals[i.bucket].plus(i.balance);
  }
  return {
    items,
    parties: [...byParty.values()].sort((a, b) => a.name.localeCompare(b.name)),
    totals,
    total: sum(items.map((i) => i.balance)),
    overdue: sum(items.filter((i) => i.bucket !== "current").map((i) => i.balance)),
  };
}

const withPayments = { payments: { include: { refunds: true } } } as const;

/** Accounts receivable: sent invoices with a balance, as of `today`. */
export async function receivables(db: PrismaClient, today: Date): Promise<AgingSchedule> {
  const invoices = await db.invoice.findMany({ where: { status: "sent" }, include: { customer: { select: { name: true } }, ...withPayments } });
  return agingSchedule(
    invoices.map((i) => ({ id: i.id, number: i.number, partyId: i.customerId, partyName: i.customer.name, date: i.invoiceDate, dueDate: i.dueDate, total: i.total, priorPaid: i.priorPaid, payments: i.payments })),
    today,
  );
}

/** Accounts payable: open bills with a balance, as of `today`. */
export async function payables(db: PrismaClient, today: Date): Promise<AgingSchedule> {
  const bills = await db.vendorBill.findMany({ where: { status: "open" }, include: { vendor: { select: { name: true } }, ...withPayments } });
  return agingSchedule(
    bills.map((b) => ({ id: b.id, number: b.billNumber, partyId: b.vendorId, partyName: b.vendor.name, date: b.billDate, dueDate: b.dueDate, total: b.total, priorPaid: b.priorPaid, payments: b.payments })),
    today,
  );
}
