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
export function expenseLines(p: { amount: Decimal; expenseAccountId: string; categoryId?: string; paidFromAccountId: string }): PostingLine[] {
  return [
    { accountId: p.expenseAccountId, debit: p.amount, categoryId: p.categoryId },
    { accountId: p.paidFromAccountId, credit: p.amount },
  ];
}

/** Money returned by a vendor: reduces the original expense. */
export function vendorRefundLines(p: { amount: Decimal; expenseAccountId: string; categoryId?: string; depositAccountId: string }): PostingLine[] {
  return [
    { accountId: p.depositAccountId, debit: p.amount },
    { accountId: p.expenseAccountId, credit: p.amount, categoryId: p.categoryId },
  ];
}

export interface BillItemAccount {
  expenseAccountId: string;
  categoryId?: string;
  amount: Decimal;
}

interface Share {
  accountId: string;
  categoryId?: string;
  amount: Decimal;
}

/**
 * Each expense account and category's share of the bill between net paid `from` and `to`.
 * Shares are cumulative pro-rata splits, so once the bill is fully paid every
 * account has received exactly its lines' total, whatever the payments were.
 */
function sharesBetween(items: BillItemAccount[], from: Decimal, to: Decimal): Share[] {
  const amounts = items.map((i) => i.amount);
  const before = splitProRata(from, amounts);
  const after = splitProRata(to, amounts);
  const shares = new Map<string, Share>();
  items.forEach((item, i) => {
    const key = `${item.expenseAccountId}|${item.categoryId ?? ""}`;
    const share = shares.get(key) ?? { accountId: item.expenseAccountId, categoryId: item.categoryId, amount: new Decimal(0) };
    shares.set(key, { ...share, amount: share.amount.plus(after[i].minus(before[i])) });
  });
  return [...shares.values()];
}

/** Lines on `side`; a negative share (a one-cent rounding shift) goes on the other side. Zero shares are dropped. */
function shareLines(shares: Share[], side: "debit" | "credit"): PostingLine[] {
  const other = side === "debit" ? "credit" : "debit";
  return shares
    .filter((s) => !s.amount.isZero())
    .map(({ accountId, categoryId, amount }) => ({ accountId, categoryId, [amount.isNegative() ? other : side]: amount.abs() }));
}

/**
 * Bill payment (full or partial): Dr each line's expense account, pro rata;
 * Cr the account paid from. `paidBefore` is the bill's net paid before this
 * payment, including any paid before go-live.
 */
export function billPaymentLines(p: { amount: Decimal; paidBefore: Decimal; paidFromAccountId: string; items: BillItemAccount[] }): PostingLine[] {
  const shares = sharesBetween(p.items, p.paidBefore, p.paidBefore.plus(p.amount));
  return [...shareLines(shares, "debit"), { accountId: p.paidFromAccountId, credit: p.amount }];
}

/** Money a vendor returned on a bill payment: the mirror of the last `amount` paid on the bill. */
export function billRefundLines(p: { amount: Decimal; paidBefore: Decimal; depositAccountId: string; items: BillItemAccount[] }): PostingLine[] {
  const shares = sharesBetween(p.items, p.paidBefore.minus(p.amount), p.paidBefore);
  return [{ accountId: p.depositAccountId, debit: p.amount }, ...shareLines(shares, "credit")];
}
