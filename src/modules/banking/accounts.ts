import type { AccountType, BankAccount, BankAccountKind, PrismaClient } from "@/generated/prisma/client";
import { accountIdByKey } from "@/modules/accounting/chart";
import { post, type PostingLine, type Tx } from "@/modules/accounting/engine";
import type { Decimal } from "@/lib/money";

export interface NewBankAccount {
  name: string;
  kind: BankAccountKind;
  institution?: string;
  description?: string;
  /** Asset kinds: money held. Credit card and loan: amount owed. Negative allowed (e.g. overdrawn). */
  openingBalance: Decimal;
  openingBalanceDate: Date;
}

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
export async function createBankAccount(db: PrismaClient, input: NewBankAccount): Promise<BankAccount> {
  return db.$transaction(async (tx) => {
    const type = ledgerTypeFor(input.kind);
    const ledgerAccount = await tx.ledgerAccount.create({
      data: { code: await nextCode(tx, type), name: input.name, type },
    });
    const bankAccount = await tx.bankAccount.create({ data: { ...input, ledgerAccountId: ledgerAccount.id } });

    if (!input.openingBalance.isZero()) {
      await post(tx, {
        date: input.openingBalanceDate,
        memo: `Opening balance: ${input.name}`,
        sourceType: "opening_balance",
        sourceId: bankAccount.id,
        lines: openingLines(ledgerAccount.id, await accountIdByKey(tx, "opening_balance_equity"), type, input.openingBalance),
      });
    }
    return bankAccount;
  });
}
