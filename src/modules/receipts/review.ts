import type { Expense, PrismaClient, Receipt, ReceiptExtraction } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { createExpenseIn, type ExpenseInput } from "@/modules/purchases/expenses";
import type { ReceiptExtractionResult } from "./extraction-schema";
import { isAttached, ReceiptError } from "./receipts";

/** Turning a receipt into an expense: pre-filled values, approval, rejection. */

type Method = ExpenseInput["method"];

/** The expense payment method for what the receipt prints; card when nothing is printed. */
export function methodFor(printed: string | null): Method {
  if (!printed) return "card";
  const text = printed.toLowerCase();
  if (/cash/.test(text)) return "cash";
  if (/che(ck|que)/.test(text)) return "check";
  if (/\bach\b|bank transfer/.test(text)) return "ach";
  if (/wire/.test(text)) return "wire";
  if (/visa|master|amex|american express|discover|card|debit|credit/.test(text)) return "card";
  return "other";
}

/** A reading with warnings, or a failed one, must be checked field by field before approval. */
export const needsReview = (x: Pick<ReceiptExtraction, "status" | "warnings"> | null) => x !== null && (x.status === "failed" || x.warnings.length > 0);

export interface Prefill {
  expenseDate: string;
  vendorId: string;
  description: string;
  categoryId: string;
  amount: string;
  method: Method;
}

/** Expense form values from the latest reading; blanks where the reading has nothing or failed. */
export function prefill(x: ReceiptExtraction | null, today: string, usableCategoryIds: Set<string>): Prefill {
  const r = x?.status === "succeeded" ? (x.result as ReceiptExtractionResult) : null;
  return {
    expenseDate: r?.transactionDate ?? today,
    vendorId: x?.vendorId ?? "",
    description: r?.description ?? r?.vendorName ?? "",
    categoryId: x?.categoryId && usableCategoryIds.has(x.categoryId) ? x.categoryId : "",
    amount: r?.totalAmount ?? "",
    method: methodFor(r?.paymentMethod ?? null),
  };
}

/**
 * Create the expense the reviewer approved (posted when `andPost`) and attach the receipt, in
 * one transaction. When the latest reading needs review, `checked` must confirm it was done.
 */
export function approveReceipt(db: PrismaClient, receiptId: string, input: ExpenseInput, andPost: boolean, checked: boolean, userId: string): Promise<Expense> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM receipts WHERE id = ${receiptId}::uuid FOR UPDATE`;
    const before = await tx.receipt.findUniqueOrThrow({ where: { id: receiptId } });
    if (isAttached(before)) throw new ReceiptError("This receipt is already attached to an expense or transaction.");
    const reading = await tx.receiptExtraction.findFirst({ where: { receiptId }, orderBy: { createdAt: "desc" } });
    if (needsReview(reading) && !checked) throw new ReceiptError("Check every field against the receipt, then tick the box to confirm.");

    const expense = await createExpenseIn(tx, input, andPost, userId);
    const after = await tx.receipt.update({ where: { id: receiptId }, data: { expenseId: expense.id, rejectedAt: null, rejectReason: null } });
    await audit(tx, { userId, action: "update", recordType: "receipt", recordId: receiptId, before, after: { ...after, approvedReadingId: reading?.id ?? null }, reason: "Approved as an expense" });
    return expense;
  });
}

/** Mark an unattached receipt as rejected, e.g. not a business expense. */
export function rejectReceipt(db: PrismaClient, receiptId: string, reason: string | null, userId: string): Promise<Receipt> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM receipts WHERE id = ${receiptId}::uuid FOR UPDATE`;
    const before = await tx.receipt.findUniqueOrThrow({ where: { id: receiptId } });
    if (isAttached(before)) throw new ReceiptError("Detach the receipt before rejecting it.");
    const after = await tx.receipt.update({ where: { id: receiptId }, data: { rejectedAt: new Date(), rejectReason: reason } });
    await audit(tx, { userId, action: "update", recordType: "receipt", recordId: receiptId, before, after, reason: reason ?? "Rejected" });
    return after;
  });
}
