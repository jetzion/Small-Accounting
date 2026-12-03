import { Decimal, sum } from "@/lib/money";

/** Shared by invoices and bills: what has been paid, net of refunds. */

interface Voidable {
  amount: Decimal;
  voidedAt: Date | null;
}

const active = (items: Voidable[]) => sum(items.filter((i) => !i.voidedAt).map((i) => i.amount));

/** Net amount paid: paid before go-live, plus payments, minus refunds. Voided records do not count. */
export function amountPaid(doc: { priorPaid: Decimal; payments: (Voidable & { refunds: Voidable[] })[] }): Decimal {
  const live = doc.payments.filter((p) => !p.voidedAt);
  return doc.priorPaid.plus(active(live)).minus(sum(live.map((p) => active(p.refunds))));
}

/** What can still be refunded on one payment. */
export const refundable = (payment: Voidable & { refunds: Voidable[] }) => payment.amount.minus(active(payment.refunds));
