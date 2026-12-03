import { z } from "zod";
import type { AccountType, BankAccount, BankAccountKind, PrismaClient } from "@/generated/prisma/client";
import { accountIdByKey } from "@/modules/accounting/chart";
import { post, type PostingLine, type Tx } from "@/modules/accounting/engine";
import { audit } from "@/lib/audit";
import { isoDate, optionalText } from "@/lib/form";
import { money, type Decimal } from "@/lib/money";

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
