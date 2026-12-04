import { z } from "zod";
import type { PrismaClient, VendorBill, VendorPayment, VendorRefund } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optionalText } from "@/lib/form";
import { money } from "@/lib/money";
import { billPaymentLines, billRefundLines } from "@/modules/accounting/document-rules";
import { accountIdByKey } from "@/modules/accounting/chart";
import { post, reverse, type Tx } from "@/modules/accounting/engine";
import { PAYING_KINDS } from "@/modules/banking/kinds";
import { amountPaid, refundable } from "@/modules/accounting/paid";
import { BillError } from "./bills";
import { PAID_BY_OWNER } from "./paid-by-owner";

const amount = decimalText(2, "Enter an amount, e.g. 250 or 249.99.").refine((v) => money(v).greaterThan(0), "Amount must be more than 0.");

export const billPaymentSchema = z.object({
  paymentDate: isoDate,
  amount,
  method: z.enum(["cash", "check", "ach", "wire", "card", "other"], "Choose a method."),
  // "owner" (paid by the owner personally) is stored as no account.
  bankAccountId: z.union([z.literal(PAID_BY_OWNER).transform(() => null), z.uuid("Choose the account it was paid from.")]),
  reference: optionalText(100),
  notes: optionalText(1000),
});

export const vendorRefundSchema = z.object({
  refundDate: isoDate,
  amount,
  bankAccountId: z.uuid("Choose the account the refund went into."),
  reason: z.string().trim().min(1, "Enter a reason.").max(500),
});

export const billVoidSchema = z.object({
  date: isoDate,
  reason: z.string().trim().min(1, "Enter a reason for voiding.").max(500),
});

export type BillPaymentInput = z.output<typeof billPaymentSchema>;
export type VendorRefundInput = z.output<typeof vendorRefundSchema>;
export type BillVoidInput = z.output<typeof billVoidSchema>;

async function payingAccount(tx: Tx, id: string) {
  const account = await tx.bankAccount.findUnique({ where: { id } });
  if (!account || !account.isActive || !PAYING_KINDS.includes(account.kind)) {
    throw new BillError("Choose an active bank, cash, or credit card account.");
  }
  return account;
}

/**
 * Lock the bill row for the rest of the transaction, then load it with its
 * items' accounts and its payments, so concurrent changes see each other's results.
 */
async function lockBill(tx: Tx, billId: string) {
  await tx.$queryRaw`SELECT id FROM vendor_bills WHERE id = ${billId}::uuid FOR UPDATE`;
  return tx.vendorBill.findUniqueOrThrow({
    where: { id: billId },
    include: {
      items: { orderBy: { position: "asc" }, include: { category: { select: { ledgerAccountId: true } } } },
      payments: { include: { refunds: true } },
    },
  });
}

type LockedBill = Awaited<ReturnType<typeof lockBill>>;

/** Each line's current expense account (from its category) and amount. */
const itemAccounts = (bill: LockedBill) => bill.items.map((i) => ({ expenseAccountId: i.category.ledgerAccountId, categoryId: i.categoryId, amount: i.amount }));

const label = (bill: LockedBill) => (bill.billNumber ? `bill ${bill.billNumber}` : "bill");

const originalEntry = (tx: Tx, sourceType: "vendor_payment" | "vendor_refund", sourceId: string) =>
  tx.journalEntry.findFirstOrThrow({ where: { sourceType, sourceId, reversesId: null } });

/**
 * Pay (part of) an open bill; the expense is recognized now, split across the bill's lines.
 * Paid by the owner (no bank account): Owner Contributions is credited instead of a money account.
 */
export async function recordBillPayment(db: PrismaClient, billId: string, input: BillPaymentInput, userId: string): Promise<VendorPayment> {
  return db.$transaction(async (tx) => {
    const bill = await lockBill(tx, billId);
    if (bill.status !== "open") throw new BillError("Payments can only be recorded on open bills.");
    const value = money(input.amount);
    const paidBefore = amountPaid(bill);
    const balance = bill.total.minus(paidBefore);
    if (value.greaterThan(balance)) throw new BillError(`The payment is more than the balance of ${balance.toFixed(2)}.`);
    const paidFromAccountId = input.bankAccountId
      ? (await payingAccount(tx, input.bankAccountId)).ledgerAccountId
      : await accountIdByKey(tx, "owner_contributions");

    const payment = await tx.vendorPayment.create({ data: { ...input, amount: value, billId } });
    await post(tx, {
      date: input.paymentDate,
      memo: `Payment on ${label(bill)}`,
      sourceType: "vendor_payment",
      sourceId: payment.id,
      createdById: userId,
      lines: billPaymentLines({ amount: value, paidBefore, paidFromAccountId, items: itemAccounts(bill) }),
    });
    await audit(tx, { userId, action: "create", recordType: "vendor_payment", recordId: payment.id, after: payment });
    return payment;
  });
}

/** Void a bill payment by reversing its entry on `date`. Its refunds must be voided first. */
export async function voidBillPayment(db: PrismaClient, id: string, input: BillVoidInput, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { billId } = await tx.vendorPayment.findUniqueOrThrow({ where: { id } });
    const bill = await lockBill(tx, billId);
    const payment = bill.payments.find((p) => p.id === id)!;
    if (payment.voidedAt) throw new BillError("This payment is already void.");
    if (payment.refunds.some((r) => !r.voidedAt)) throw new BillError("Void this payment's refunds first.");

    await reverse(tx, (await originalEntry(tx, "vendor_payment", id)).id, input.date, input.reason, userId);
    const after = await tx.vendorPayment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "vendor_payment", recordId: id, before: payment, after, reason: input.reason });
  });
}

/** Money the vendor returned against one payment: reduces the expense and reopens the bill's balance. */
export async function recordVendorRefund(db: PrismaClient, paymentId: string, input: VendorRefundInput, userId: string): Promise<VendorRefund> {
  return db.$transaction(async (tx) => {
    const { billId } = await tx.vendorPayment.findUniqueOrThrow({ where: { id: paymentId } });
    const bill = await lockBill(tx, billId);
    const payment = bill.payments.find((p) => p.id === paymentId)!;
    if (payment.voidedAt) throw new BillError("This payment is void; it cannot be refunded.");
    if (input.refundDate < payment.paymentDate) throw new BillError("The refund date is before the payment date.");
    const value = money(input.amount);
    const available = refundable(payment);
    if (value.greaterThan(available)) throw new BillError(`The refund is more than the ${available.toFixed(2)} left on this payment.`);
    const deposit = await payingAccount(tx, input.bankAccountId);

    const refund = await tx.vendorRefund.create({ data: { ...input, amount: value, vendorPaymentId: paymentId } });
    await post(tx, {
      date: input.refundDate,
      memo: `Vendor refund on ${label(bill)}: ${input.reason}`,
      sourceType: "vendor_refund",
      sourceId: refund.id,
      createdById: userId,
      lines: billRefundLines({ amount: value, paidBefore: amountPaid(bill), depositAccountId: deposit.ledgerAccountId, items: itemAccounts(bill) }),
    });
    await audit(tx, { userId, action: "create", recordType: "vendor_refund", recordId: refund.id, after: refund });
    return refund;
  });
}

/** Void a vendor refund. Refused if the bill would then be overpaid. */
export async function voidVendorRefund(db: PrismaClient, id: string, input: BillVoidInput, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { billId } = await tx.vendorPayment.findFirstOrThrow({ where: { refunds: { some: { id } } } });
    const bill = await lockBill(tx, billId);
    // Read after the lock, so a concurrent void of the same refund is seen.
    const refund = bill.payments.flatMap((p) => p.refunds).find((r) => r.id === id)!;
    if (refund.voidedAt) throw new BillError("This refund is already void.");
    if (refund.amount.greaterThan(bill.total.minus(amountPaid(bill)))) {
      throw new BillError("Voiding this refund would make the bill overpaid. Void a later payment first.");
    }

    await reverse(tx, (await originalEntry(tx, "vendor_refund", id)).id, input.date, input.reason, userId);
    const after = await tx.vendorRefund.update({ where: { id }, data: { voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "vendor_refund", recordId: id, before: refund, after, reason: input.reason });
  });
}

/** Void an open bill. Net payments (including any paid before go-live) must be zero. */
export async function voidBill(db: PrismaClient, id: string, reason: string, userId: string): Promise<VendorBill> {
  if (!reason.trim()) throw new BillError("Enter a reason for voiding.");
  return db.$transaction(async (tx) => {
    const before = await lockBill(tx, id);
    if (before.status !== "open") throw new BillError("Only open bills can be voided; delete a draft instead.");
    if (!amountPaid(before).isZero()) throw new BillError("This bill has payments; it cannot be voided.");
    const after = await tx.vendorBill.update({ where: { id }, data: { status: "void", voidedAt: new Date(), voidReason: reason.trim() } });
    await audit(tx, { userId, action: "void", recordType: "vendor_bill", recordId: id, before, after, reason: reason.trim() });
    return after;
  });
}
