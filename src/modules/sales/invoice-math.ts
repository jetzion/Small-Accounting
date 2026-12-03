import { Decimal, sum, toCents } from "@/lib/money";

/** Line amount: quantity x unit price, rounded to cents. */
export function itemAmount(quantity: Decimal, unitPrice: Decimal): Decimal {
  return toCents(quantity.times(unitPrice));
}

/** Subtotal of the line amounts, and the total after the whole-invoice discount. */
export function invoiceTotals(items: { quantity: Decimal; unitPrice: Decimal }[], discount: Decimal) {
  const subtotal = sum(items.map((i) => itemAmount(i.quantity, i.unitPrice)));
  return { subtotal, total: subtotal.minus(discount) };
}

/** Invoice date plus payment terms in days. Dates are calendar days at UTC midnight. */
export function dueDateFor(invoiceDate: Date, termsDays: number): Date {
  const due = new Date(invoiceDate);
  due.setUTCDate(due.getUTCDate() + termsDays);
  return due;
}

/** e.g. INV-2026-0001 */
export function formatInvoiceNumber(prefix: string, year: number, sequence: number): string {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export type InvoiceDisplayStatus = "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void";

/**
 * Status shown to the user. `paid` is everything received so far (prior paid
 * plus payments, net of refunds). Overdue: unpaid balance after the due date.
 */
export function invoiceStatus(
  invoice: { status: "draft" | "sent" | "void"; total: Decimal; dueDate: Date },
  paid: Decimal,
  today: Date,
): InvoiceDisplayStatus {
  if (invoice.status !== "sent") return invoice.status;
  const balance = invoice.total.minus(paid);
  if (balance.lessThanOrEqualTo(0)) return "paid";
  if (invoice.dueDate < today) return "overdue";
  return paid.greaterThan(0) ? "partially_paid" : "sent";
}

interface Voidable {
  amount: Decimal;
  voidedAt: Date | null;
}

const active = (items: Voidable[]) => sum(items.filter((i) => !i.voidedAt).map((i) => i.amount));

/** Net amount received: paid before go-live, plus payments, minus refunds. Voided records do not count. */
export function amountPaid(invoice: { priorPaid: Decimal; payments: (Voidable & { refunds: Voidable[] })[] }): Decimal {
  const live = invoice.payments.filter((p) => !p.voidedAt);
  return invoice.priorPaid.plus(active(live)).minus(sum(live.map((p) => active(p.refunds))));
}

/** What can still be refunded on one payment. */
export const refundable = (payment: Voidable & { refunds: Voidable[] }) => payment.amount.minus(active(payment.refunds));
