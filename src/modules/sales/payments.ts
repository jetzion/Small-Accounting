import { z } from "zod";
import type { CustomerPayment, CustomerRefund, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optionalText } from "@/lib/form";
import { money } from "@/lib/money";
import { accountIdByKey } from "@/modules/accounting/chart";
import { customerPaymentLines, customerRefundLines } from "@/modules/accounting/document-rules";
import { openEntries, post, removeEntries, reverse, type Tx } from "@/modules/accounting/engine";
import { DEPOSIT_KINDS } from "@/modules/banking/kinds";
import { amountPaid, refundable } from "@/modules/accounting/paid";
import { InvoiceError } from "./invoices";

const amount = decimalText(2, "Enter an amount, e.g. 250 or 249.99.").refine((v) => money(v).greaterThan(0), "Amount must be more than 0.");

export const paymentSchema = z.object({
  paymentDate: isoDate,
  amount,
  method: z.enum(["cash", "check", "ach", "wire", "card", "other"], "Choose a method."),
  bankAccountId: z.uuid("Choose a deposit account."),
  reference: optionalText(100),
  notes: optionalText(1000),
});

export const refundSchema = z.object({
  refundDate: isoDate,
  amount,
  bankAccountId: z.uuid("Choose the account the refund was paid from."),
  reason: z.string().trim().min(1, "Enter a reason.").max(500),
});

export const voidSchema = z.object({
  date: isoDate,
  reason: z.string().trim().min(1, "Enter a reason for voiding.").max(500),
});

export type PaymentInput = z.output<typeof paymentSchema>;
export type RefundInput = z.output<typeof refundSchema>;
export type VoidInput = z.output<typeof voidSchema>;

async function cashAccount(tx: Tx, id: string) {
  const account = await tx.bankAccount.findUnique({ where: { id } });
  if (!account || !account.isActive || !DEPOSIT_KINDS.includes(account.kind)) {
    throw new InvoiceError("Choose an active bank or cash account.");
  }
  return account;
}

/**
 * Lock the invoice row for the rest of the transaction, then load it with its
 * payments. Concurrent payments, refunds, and voids on the same invoice wait
 * here, so each sees the balance the previous one left.
 */
async function lockInvoice(tx: Tx, invoiceId: string) {
  await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;
  return tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: { include: { refunds: true } } } });
}

const balanceOf = (invoice: Awaited<ReturnType<typeof lockInvoice>>) => invoice.total.minus(amountPaid(invoice));

/** The original (not reversal) entry posted for a source record. */
const originalEntry = (tx: Tx, sourceType: "customer_payment" | "customer_refund", sourceId: string) =>
  tx.journalEntry.findFirstOrThrow({ where: { sourceType, sourceId, reversesId: null } });

/** The payment's entry: the deposit account is debited and Business Revenue credited on the payment date. */
async function postPayment(tx: Tx, payment: CustomerPayment, invoiceNumber: string | null, depositAccountId: string, userId: string) {
  await post(tx, {
    date: payment.paymentDate,
    memo: `Payment on ${invoiceNumber}`,
    sourceType: "customer_payment",
    sourceId: payment.id,
    createdById: userId,
    lines: customerPaymentLines({ amount: payment.amount, depositAccountId, revenueAccountId: await accountIdByKey(tx, "business_revenue") }),
  });
}

/** Record money received on a sent invoice and post it to Business Revenue. */
export async function recordCustomerPayment(db: PrismaClient, invoiceId: string, input: PaymentInput, userId: string): Promise<CustomerPayment> {
  return db.$transaction(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    if (invoice.status !== "sent") throw new InvoiceError("Payments can only be recorded on sent invoices.");
    const value = money(input.amount);
    const balance = balanceOf(invoice);
    if (value.greaterThan(balance)) throw new InvoiceError(`The payment is more than the balance of ${balance.toFixed(2)}.`);
    const deposit = await cashAccount(tx, input.bankAccountId);

    const payment = await tx.customerPayment.create({ data: { ...input, amount: value, invoiceId } });
    await postPayment(tx, payment, invoice.number, deposit.ledgerAccountId, userId);
    await audit(tx, { userId, action: "create", recordType: "customer_payment", recordId: payment.id, after: payment });
    return payment;
  });
}

/**
 * Correct a recorded payment in place: the record is changed and its ledger entry replaced with one
 * for the new values. An exception to "posted entries are never edited"; the audit log keeps the old
 * record and entry. Refused on a void payment, with refunds that are not void, when the new amount
 * exceeds what the invoice allows, or when the old or new date is in closed books.
 */
export async function correctCustomerPayment(db: PrismaClient, id: string, input: PaymentInput, userId: string): Promise<CustomerPayment> {
  return db.$transaction(async (tx) => {
    const { invoiceId } = await tx.customerPayment.findUniqueOrThrow({ where: { id } });
    const invoice = await lockInvoice(tx, invoiceId);
    const before = invoice.payments.find((p) => p.id === id)!;
    if (before.voidedAt) throw new InvoiceError("This payment is void; it cannot be edited.");
    if (before.refunds.some((r) => !r.voidedAt)) throw new InvoiceError("This payment has refunds; void them first.");
    const value = money(input.amount);
    const allowed = balanceOf(invoice).plus(before.amount);
    if (value.greaterThan(allowed)) throw new InvoiceError(`The payment is more than the ${allowed.toFixed(2)} left on the invoice.`);
    const deposit = await cashAccount(tx, input.bankAccountId);

    const entries = await openEntries(tx, "customer_payment", id);
    await removeEntries(tx, entries);
    const after = await tx.customerPayment.update({ where: { id }, data: { ...input, amount: value } });
    await postPayment(tx, after, invoice.number, deposit.ledgerAccountId, userId);
    await audit(tx, { userId, action: "update", recordType: "customer_payment", recordId: id, before: { payment: before, entries }, after, reason: "Corrected" });
    return after;
  });
}

/** Void a payment by reversing its entry on `date`. Its refunds must be voided first. */
export async function voidCustomerPayment(db: PrismaClient, id: string, input: VoidInput, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { invoiceId } = await tx.customerPayment.findUniqueOrThrow({ where: { id } });
    const invoice = await lockInvoice(tx, invoiceId);
    const payment = invoice.payments.find((p) => p.id === id)!;
    if (payment.voidedAt) throw new InvoiceError("This payment is already void.");
    if (payment.refunds.some((r) => !r.voidedAt)) throw new InvoiceError("Void this payment's refunds first.");

    await reverse(tx, (await originalEntry(tx, "customer_payment", id)).id, input.date, input.reason, userId);
    const after = await tx.customerPayment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "customer_payment", recordId: id, before: payment, after, reason: input.reason });
  });
}

/** Return money to the customer against one payment, reducing Business Revenue. */
export async function recordCustomerRefund(db: PrismaClient, paymentId: string, input: RefundInput, userId: string): Promise<CustomerRefund> {
  return db.$transaction(async (tx) => {
    const { invoiceId } = await tx.customerPayment.findUniqueOrThrow({ where: { id: paymentId } });
    const invoice = await lockInvoice(tx, invoiceId);
    const payment = invoice.payments.find((p) => p.id === paymentId)!;
    if (payment.voidedAt) throw new InvoiceError("This payment is void; it cannot be refunded.");
    if (input.refundDate < payment.paymentDate) throw new InvoiceError("The refund date is before the payment date.");
    const value = money(input.amount);
    const available = refundable(payment);
    if (value.greaterThan(available)) throw new InvoiceError(`The refund is more than the ${available.toFixed(2)} left on this payment.`);
    const paidFrom = await cashAccount(tx, input.bankAccountId);

    const refund = await tx.customerRefund.create({ data: { ...input, amount: value, customerPaymentId: paymentId } });
    await post(tx, {
      date: input.refundDate,
      memo: `Refund on ${invoice.number}: ${input.reason}`,
      sourceType: "customer_refund",
      sourceId: refund.id,
      createdById: userId,
      lines: customerRefundLines({
        amount: value,
        paidFromAccountId: paidFrom.ledgerAccountId,
        revenueAccountId: await accountIdByKey(tx, "business_revenue"),
      }),
    });
    await audit(tx, { userId, action: "create", recordType: "customer_refund", recordId: refund.id, after: refund });
    return refund;
  });
}

/** Void a refund (the money was not actually returned). Refused if the invoice would then be overpaid. */
export async function voidCustomerRefund(db: PrismaClient, id: string, input: VoidInput, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { customerPayment } = await tx.customerRefund.findUniqueOrThrow({ where: { id }, include: { customerPayment: true } });
    const invoice = await lockInvoice(tx, customerPayment.invoiceId);
    // Read after the lock, so a concurrent void of the same refund is seen.
    const refund = invoice.payments.flatMap((p) => p.refunds).find((r) => r.id === id)!;
    if (refund.voidedAt) throw new InvoiceError("This refund is already void.");
    if (refund.amount.greaterThan(balanceOf(invoice))) {
      throw new InvoiceError("Voiding this refund would make the invoice overpaid. Void a later payment first.");
    }

    await reverse(tx, (await originalEntry(tx, "customer_refund", id)).id, input.date, input.reason, userId);
    const after = await tx.customerRefund.update({ where: { id }, data: { voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "customer_refund", recordId: id, before: refund, after, reason: input.reason });
  });
}
