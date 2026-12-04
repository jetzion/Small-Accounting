import { z } from "zod";
import type { AccountType, BankAccount, BankAccountKind, ManualTransaction, PrismaClient } from "@/generated/prisma/client";
import { accountIdByKey } from "@/modules/accounting/chart";
import { post, type PostingLine, type Tx } from "@/modules/accounting/engine";
import { audit } from "@/lib/audit";
import { isoDate, optionalText } from "@/lib/form";
import { formatUSD, money, type Decimal } from "@/lib/money";

export interface NewBankAccount {
  name: string;
  kind: BankAccountKind;
  institution?: string | null;
  description?: string | null;
  /** Asset kinds: money held. Credit card and loan: amount owed. Negative allowed (e.g. overdrawn). */
  openingBalance: Decimal;
  openingBalanceDate: Date;
}

/** New account form. The opening balance may be negative (e.g. an overdrawn account). */
export const bankAccountSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required.").max(100),
    kind: z.enum(["checking", "savings", "cash", "credit_card", "loan", "other"], "Choose a type."),
    institution: optionalText(100),
    description: optionalText(500),
    openingBalance: z.preprocess(
      (v) => (v === "" ? "0" : v),
      z.string().trim().regex(/^-?\d{1,13}(\.\d{1,2})?$/, "Enter an amount, e.g. 1500 or -25.50."),
    ),
    openingBalanceDate: isoDate,
  })
  .transform((v) => ({ ...v, openingBalance: money(v.openingBalance) }));

/** Credit cards and loans are liabilities; everything else is an asset. */
export function ledgerTypeFor(kind: BankAccountKind): AccountType {
  return kind === "credit_card" || kind === "loan" ? "LIABILITY" : "ASSET";
}

/** Next free code in the 1000s (assets) or 2000s (liabilities). */
async function nextCode(tx: Tx, type: AccountType): Promise<string> {
  const prefix = type === "ASSET" ? "1" : "2";
  const existing = await tx.ledgerAccount.findMany({ where: { code: { startsWith: prefix } }, select: { code: true } });
  const highest = Math.max(Number(`${prefix}000`) - 1, ...existing.map((a) => Number(a.code)));
  return String(highest + 1);
}

/** Opening balance lines against Opening Balance Equity. */
function openingLines(accountId: string, equityId: string, type: AccountType, amount: Decimal): PostingLine[] {
  const increasesAccount = amount.isPositive();
  const debitAccount = (type === "ASSET") === increasesAccount;
  const value = amount.abs();
  return debitAccount
    ? [{ accountId, debit: value }, { accountId: equityId, credit: value }]
    : [{ accountId: equityId, debit: value }, { accountId, credit: value }];
}

/** Create a money account, its ledger account, and its opening balance entry. */
export async function createBankAccount(db: PrismaClient, input: NewBankAccount, userId: string): Promise<BankAccount> {
  return db.$transaction(async (tx) => {
    const type = ledgerTypeFor(input.kind);
    const ledgerAccount = await tx.ledgerAccount.create({
      data: { code: await nextCode(tx, type), name: input.name, type },
    });
    const bankAccount = await tx.bankAccount.create({
      data: {
        ledgerAccountId: ledgerAccount.id,
        name: input.name,
        kind: input.kind,
        institution: input.institution,
        description: input.description,
        openingBalance: input.openingBalance,
        openingBalanceDate: input.openingBalanceDate,
      },
    });

    if (!input.openingBalance.isZero()) {
      await post(tx, {
        date: input.openingBalanceDate,
        memo: `Opening balance: ${input.name}`,
        sourceType: "opening_balance",
        sourceId: bankAccount.id,
        createdById: userId,
        lines: openingLines(ledgerAccount.id, await accountIdByKey(tx, "opening_balance_equity"), type, input.openingBalance),
      });
    }
    await audit(tx, { userId, action: "create", recordType: "bank_account", recordId: bankAccount.id, after: bankAccount });
    return bankAccount;
  });
}

export class BankAccountError extends Error {}

/** Editable details. Type and opening balance are fixed once posted. */
export const bankAccountDetailsSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100),
  institution: optionalText(100),
  description: optionalText(500),
});

export type BankAccountDetails = z.output<typeof bankAccountDetailsSchema>;

/** Change name, institution, or description; the ledger account keeps the same name. */
export async function updateBankAccount(db: PrismaClient, id: string, input: BankAccountDetails, userId: string): Promise<BankAccount> {
  return db.$transaction(async (tx) => {
    const before = await tx.bankAccount.findUniqueOrThrow({ where: { id } });
    const after = await tx.bankAccount.update({ where: { id }, data: input });
    await tx.ledgerAccount.update({ where: { id: before.ledgerAccountId }, data: { name: input.name } });
    await audit(tx, { userId, action: "update", recordType: "bank_account", recordId: id, before, after });
    return after;
  });
}

/** Hide an account from pickers (its history stays) or bring it back. The default deposit account cannot be deactivated. */
export async function setBankAccountActive(db: PrismaClient, id: string, isActive: boolean, userId: string): Promise<BankAccount> {
  return db.$transaction(async (tx) => {
    const before = await tx.bankAccount.findUniqueOrThrow({ where: { id } });
    const settings = await tx.businessSettings.findUnique({ where: { id: 1 } });
    if (!isActive && settings?.defaultBankAccountId === id) {
      throw new BankAccountError("This is the default deposit account in Settings; choose another default first.");
    }
    const after = await tx.bankAccount.update({ where: { id }, data: { isActive } });
    await audit(tx, { userId, action: "update", recordType: "bank_account", recordId: id, before, after });
    return after;
  });
}

/** Correct opening balance form: the right figure, signed as on the new account form. */
export const openingBalanceSchema = z.object({
  openingBalance: z.string().trim().regex(/^-?\d{1,13}(\.\d{1,2})?$/, "Enter an amount, e.g. 1500 or -25.50.").transform(money),
});

/**
 * Correct a bank account's opening balance. The difference is posted on the opening date against
 * Opening Balance Equity, as an opening balance correction transaction, and the account keeps the
 * corrected figure. Refused when the opening date is in closed books.
 */
export async function correctOpeningBalance(db: PrismaClient, id: string, openingBalance: Decimal, userId: string): Promise<ManualTransaction> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM bank_accounts WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.bankAccount.findUniqueOrThrow({ where: { id } });
    const { type } = await tx.ledgerAccount.findUniqueOrThrow({ where: { id: before.ledgerAccountId } });
    const difference = openingBalance.minus(before.openingBalance);
    if (difference.isZero()) throw new BankAccountError("That is already the opening balance.");

    const lines = openingLines(before.ledgerAccountId, await accountIdByKey(tx, "opening_balance_equity"), type, difference);
    const debitsAccount = lines[0].accountId === before.ledgerAccountId;
    const memo = `Opening balance of ${before.name} corrected from ${formatUSD(before.openingBalance)} to ${formatUSD(openingBalance)}`;
    const record = await tx.manualTransaction.create({
      data: {
        type: "opening_balance_correction",
        txnDate: before.openingBalanceDate,
        amount: difference.abs(),
        toBankAccountId: debitsAccount ? id : null,
        fromBankAccountId: debitsAccount ? null : id,
        memo,
      },
    });
    await post(tx, { date: before.openingBalanceDate, memo, sourceType: "manual_transaction", sourceId: record.id, createdById: userId, lines });
    const after = await tx.bankAccount.update({ where: { id }, data: { openingBalance } });
    await audit(tx, { userId, action: "create", recordType: "manual_transaction", recordId: record.id, after: record });
    await audit(tx, { userId, action: "update", recordType: "bank_account", recordId: id, before, after, reason: memo });
    return record;
  });
}
