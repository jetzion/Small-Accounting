import type { ManualTransaction, ManualTransactionType, PrismaClient } from "@/generated/prisma/client";
import { accountIdByKey } from "@/modules/accounting/chart";
import { LedgerError, post, reverse, type Tx } from "@/modules/accounting/engine";
import { manualTransactionLines, type ManualSystemAccounts } from "@/modules/accounting/rules";
import { audit } from "@/lib/audit";
import { Decimal } from "@/lib/money";

export interface NewManualTransaction {
  type: ManualTransactionType;
  /** Cash date, as UTC midnight. */
  txnDate: Date;
  amount: Decimal;
  interestAmount?: Decimal;
  fromBankAccountId?: string;
  toBankAccountId?: string;
  memo?: string;
}

async function systemAccounts(tx: Tx): Promise<ManualSystemAccounts> {
  return {
    ownerContributions: await accountIdByKey(tx, "owner_contributions"),
    ownerDistributions: await accountIdByKey(tx, "owner_distributions"),
    otherIncome: await accountIdByKey(tx, "other_income"),
    interestExpense: await accountIdByKey(tx, "interest_expense"),
  };
}

const findAccount = (tx: Tx, id?: string) =>
  id ? tx.bankAccount.findUniqueOrThrow({ where: { id } }) : Promise.resolve(undefined);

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
      memo: input.memo ?? input.type.replaceAll("_", " "),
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
    const record = await tx.manualTransaction.findUniqueOrThrow({ where: { id } });
    if (record.voidedAt) throw new LedgerError("This transaction is already void.");
    const entry = await tx.journalEntry.findFirstOrThrow({
      where: { sourceType: "manual_transaction", sourceId: id, reversesId: null },
    });
    await reverse(tx, entry.id, date, reason, userId);
    const voided = await tx.manualTransaction.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason } });
    await audit(tx, { userId, action: "void", recordType: "manual_transaction", recordId: id, before: record, after: voided, reason });
  });
}
