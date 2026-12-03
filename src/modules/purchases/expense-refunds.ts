import type { PrismaClient, VendorRefund } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { money } from "@/lib/money";
import { vendorRefundLines } from "@/modules/accounting/document-rules";
import { post, reverse, type Tx } from "@/modules/accounting/engine";
import { refundable } from "@/modules/accounting/paid";
import { PAYING_KINDS } from "@/modules/banking/kinds";
import type { BillVoidInput, VendorRefundInput } from "./bill-payments";
import { ExpenseError, lockExpense } from "./expenses";

/** Money a vendor returned against a posted expense: reduces that expense in the period received. */
export async function recordExpenseRefund(db: PrismaClient, expenseId: string, input: VendorRefundInput, userId: string): Promise<VendorRefund> {
  return db.$transaction(async (tx) => {
    const expense = await lockExpense(tx, expenseId);
    if (expense.status !== "posted") throw new ExpenseError("Refunds can only be recorded on posted expenses.");
    if (input.refundDate < expense.expenseDate) throw new ExpenseError("The refund date is before the expense date.");
    const value = money(input.amount);
    const available = refundable(expense);
    if (value.greaterThan(available)) throw new ExpenseError(`The refund is more than the ${available.toFixed(2)} left on this expense.`);
    const deposit = await tx.bankAccount.findUnique({ where: { id: input.bankAccountId } });
    if (!deposit || !deposit.isActive || !PAYING_KINDS.includes(deposit.kind)) {
      throw new ExpenseError("Choose an active bank, cash, or credit card account.");
    }
    const category = await tx.expenseCategory.findUniqueOrThrow({ where: { id: expense.categoryId } });

    const refund = await tx.vendorRefund.create({ data: { ...input, amount: value, expenseId } });
    await post(tx, {
      date: input.refundDate,
      memo: `Vendor refund on expense ${expense.description}: ${input.reason}`,
      sourceType: "vendor_refund",
      sourceId: refund.id,
      createdById: userId,
      lines: vendorRefundLines({ amount: value, expenseAccountId: category.ledgerAccountId, categoryId: category.id, depositAccountId: deposit.ledgerAccountId }),
    });
    await audit(tx, { userId, action: "create", recordType: "vendor_refund", recordId: refund.id, after: refund });
    return refund;
  });
}

/** Void a refund on an expense by reversing its entry on `date`. */
export async function voidExpenseRefund(db: PrismaClient, id: string, input: BillVoidInput, userId: string): Promise<void> {
  await db.$transaction(async (tx: Tx) => {
    const { id: expenseId } = await tx.expense.findFirstOrThrow({ where: { refunds: { some: { id } } } });
    // Read after the lock, so a concurrent void of the same refund is seen.
    const refund = (await lockExpense(tx, expenseId)).refunds.find((r) => r.id === id)!;
    if (refund.voidedAt) throw new ExpenseError("This refund is already void.");
    const entry = await tx.journalEntry.findFirstOrThrow({ where: { sourceType: "vendor_refund", sourceId: id, reversesId: null } });
    await reverse(tx, entry.id, input.date, input.reason, userId);
    const after = await tx.vendorRefund.update({ where: { id }, data: { voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "vendor_refund", recordId: id, before: refund, after, reason: input.reason });
  });
}
