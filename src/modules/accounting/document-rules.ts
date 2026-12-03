import { Decimal, splitProRata } from "@/lib/money";
import type { PostingLine } from "./engine";

/*
 * Posting rules for invoices, bills, and expenses. Each returns balanced
 * journal lines for one cash movement; the caller posts them with `post()`.
 * "Paid from" / "deposit to" may be a bank, cash, or credit card ledger
 * account: an expense paid by card credits the card (a liability), which is
 * the cash-basis expense; paying the card later is a manual card_payment.
 */

/** Customer payment received (full or partial): only the amount received is revenue. */
export function customerPaymentLines(p: { amount: Decimal; depositAccountId: string; revenueAccountId: string }): PostingLine[] {
  return [
    { accountId: p.depositAccountId, debit: p.amount },
    { accountId: p.revenueAccountId, credit: p.amount },
  ];
}

/** Money returned to a customer: reverses revenue by the refunded amount. */
export function customerRefundLines(p: { amount: Decimal; paidFromAccountId: string; revenueAccountId: string }): PostingLine[] {
  return [
    { accountId: p.revenueAccountId, debit: p.amount },
    { accountId: p.paidFromAccountId, credit: p.amount },
  ];
}

/** Expense paid from a bank, cash, or credit card account. */
export function expenseLines(p: { amount: Decimal; expenseAccountId: string; paidFromAccountId: string }): PostingLine[] {
  return [
    { accountId: p.expenseAccountId, debit: p.amount },
    { accountId: p.paidFromAccountId, credit: p.amount },
  ];
}

/** Money returned by a vendor: reduces the original expense. */
export function vendorRefundLines(p: { amount: Decimal; expenseAccountId: string; depositAccountId: string }): PostingLine[] {
  return [
    { accountId: p.depositAccountId, debit: p.amount },
    { accountId: p.expenseAccountId, credit: p.amount },
  ];
}

/**
 * Bill payment (full or partial). The amount is split across the bill's lines
 * in proportion to each line's amount. Lines sharing an expense account are
 * combined, and parts that round to zero are dropped.
 */
export function billPaymentLines(p: {
  amount: Decimal;
  paidFromAccountId: string;
  items: { expenseAccountId: string; amount: Decimal }[];
}): PostingLine[] {
  const parts = splitProRata(
    p.amount,
    p.items.map((i) => i.amount),
  );
  const byAccount = new Map<string, Decimal>();
  p.items.forEach((item, i) => {
    byAccount.set(item.expenseAccountId, (byAccount.get(item.expenseAccountId) ?? new Decimal(0)).plus(parts[i]));
  });
  const debits: PostingLine[] = [...byAccount]
    .filter(([, amount]) => !amount.isZero())
    .map(([accountId, amount]) => ({ accountId, debit: amount }));
  return [...debits, { accountId: p.paidFromAccountId, credit: p.amount }];
}
