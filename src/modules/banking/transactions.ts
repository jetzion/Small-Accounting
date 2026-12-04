import { z } from "zod";
import type { ManualTransaction, ManualTransactionType, PrismaClient } from "@/generated/prisma/client";
import { accountIdByKey } from "@/modules/accounting/chart";
import { LedgerError, post, reverse, type Tx } from "@/modules/accounting/engine";
import { manualTransactionLines, type ManualSystemAccounts } from "@/modules/accounting/rules";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optional, optionalText } from "@/lib/form";
import { Decimal, money } from "@/lib/money";
import { TRANSACTION_LABELS, type EnteredTransactionType } from "./labels";

export interface NewManualTransaction {
  type: EnteredTransactionType;
  /** Cash date, as UTC midnight. */
  txnDate: Date;
  amount: Decimal;
  interestAmount?: Decimal;
  fromBankAccountId?: string;
  toBankAccountId?: string;
  memo?: string;
}

/** A field the form may leave out (it shows only the accounts a type uses). */
const omitted = <T extends z.ZodType>(schema: T) => z.preprocess((v) => v ?? "", schema);

/** Manual transaction form. Interest applies to loan payments and is part of the amount. */
export const manualTransactionSchema = z
  .object({
    type: z.enum(["transfer", "card_payment", "loan_received", "loan_payment", "owner_contribution", "owner_distribution", "other_income"], "Choose a type."),
    txnDate: isoDate,
    amount: decimalText(2, "Enter an amount, e.g. 500 or 499.99.").refine((v) => money(v).greaterThan(0), "Amount must be more than 0."),
    interestAmount: omitted(z.preprocess((v) => (v === "" ? "0" : v), decimalText(2, "Enter the interest, e.g. 25.50, or leave it blank."))),
    fromBankAccountId: omitted(optional(z.uuid("Choose an account."))),
    toBankAccountId: omitted(optional(z.uuid("Choose an account."))),
    memo: omitted(optionalText(500)),
  })
  .superRefine((v, ctx) => {
    if (money(v.interestAmount).greaterThan(money(v.amount))) {
      ctx.addIssue({ code: "custom", path: ["interestAmount"], message: "Interest cannot be more than the payment." });
    }
  })
  .transform(
    (v): NewManualTransaction => ({
      type: v.type,
      txnDate: v.txnDate,
      amount: money(v.amount),
      interestAmount: money(v.interestAmount),
      fromBankAccountId: v.fromBankAccountId ?? undefined,
      toBankAccountId: v.toBankAccountId ?? undefined,
      memo: v.memo ?? undefined,
    }),
  );

async function systemAccounts(tx: Tx): Promise<ManualSystemAccounts> {
  return {
    ownerContributions: await accountIdByKey(tx, "owner_contributions"),
    ownerDistributions: await accountIdByKey(tx, "owner_distributions"),
    otherIncome: await accountIdByKey(tx, "other_income"),
    interestExpense: await accountIdByKey(tx, "interest_expense"),
  };
}

/** The account, which must be active; undefined when none is given. */
async function findAccount(tx: Tx, id?: string) {
  if (!id) return undefined;
  const account = await tx.bankAccount.findUniqueOrThrow({ where: { id } });
  if (!account.isActive) throw new LedgerError(`${account.name} is inactive; reactivate it first.`);
  return account;
}

/** Record a transfer, loan, owner, card payment, or other income transaction and post it. */
export async function recordManualTransaction(
  db: PrismaClient,
  input: NewManualTransaction,
  userId: string,
): Promise<ManualTransaction> {
  return db.$transaction(async (tx) => {
    const interestAmount = input.interestAmount ?? new Decimal(0);
    const lines = manualTransactionLines(
      {
        type: input.type,
        amount: input.amount,
        interestAmount,
        from: await findAccount(tx, input.fromBankAccountId),
        to: await findAccount(tx, input.toBankAccountId),
      },
      await systemAccounts(tx),
    );
    const record = await tx.manualTransaction.create({
      data: {
        type: input.type,
        txnDate: input.txnDate,
        amount: input.amount,
        interestAmount,
        fromBankAccountId: input.fromBankAccountId,
        toBankAccountId: input.toBankAccountId,
        memo: input.memo,
      },
    });
    await post(tx, {
      date: input.txnDate,
      memo: input.memo ?? TRANSACTION_LABELS[input.type],
      sourceType: "manual_transaction",
      sourceId: record.id,
      createdById: userId,
      lines,
    });
    await audit(tx, { userId, action: "create", recordType: "manual_transaction", recordId: record.id, after: record });
    return record;
  });
}

/** Void a manual transaction by reversing its entry on `date`. The record is kept. */
export async function voidManualTransaction(
  db: PrismaClient,
  id: string,
  date: Date,
  reason: string,
  userId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    // Locked, so a second void at the same time sees the first.
    await tx.$queryRaw`SELECT id FROM manual_transactions WHERE id = ${id}::uuid FOR UPDATE`;
    const record = await tx.manualTransaction.findUniqueOrThrow({ where: { id } });
    if (record.voidedAt) throw new LedgerError("This transaction is already void.");
    if (record.type === "opening_balance_correction") {
      throw new LedgerError("An opening balance correction cannot be voided; correct the opening balance again on its bank account.");
    }
    const entry = await tx.journalEntry.findFirstOrThrow({
      where: { sourceType: "manual_transaction", sourceId: id, reversesId: null },
    });
    await reverse(tx, entry.id, date, reason, userId);
    const voided = await tx.manualTransaction.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason } });
    await audit(tx, { userId, action: "void", recordType: "manual_transaction", recordId: id, before: record, after: voided, reason });
  });
}

/** Manual transactions within [from, to] (both optional) and of `type`, newest first, with account names. */
export function listManualTransactions(db: PrismaClient, f: { from?: Date; to?: Date; type?: ManualTransactionType } = {}) {
  return db.manualTransaction.findMany({
    where: { txnDate: { gte: f.from, lte: f.to }, type: f.type },
    include: { fromBankAccount: { select: { name: true } }, toBankAccount: { select: { name: true } } },
    orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
  });
}
