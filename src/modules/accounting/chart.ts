import type { AccountType, PrismaClient } from "@/generated/prisma/client";

/** Accounts the posting engine looks up by key instead of by id. */
export type SystemKey =
  | "owner_contributions"
  | "owner_distributions"
  | "opening_balance_equity"
  | "business_revenue"
  | "other_income"
  | "interest_expense";

interface DefaultAccount {
  code: string;
  name: string;
  type: AccountType;
  systemKey?: SystemKey;
}

/**
 * Default chart of accounts. Bank, cash, credit card, and loan accounts are
 * not listed: each gets its own ledger account when it is created.
 * Retained earnings is computed by reports, not stored in an account.
 */
export const DEFAULT_ACCOUNTS: DefaultAccount[] = [
  { code: "3000", name: "Owner's Equity", type: "EQUITY" },
  { code: "3100", name: "Owner Contributions", type: "EQUITY", systemKey: "owner_contributions" },
  { code: "3200", name: "Owner Distributions", type: "EQUITY", systemKey: "owner_distributions" },
  { code: "3900", name: "Opening Balance Equity", type: "EQUITY", systemKey: "opening_balance_equity" },
  { code: "4000", name: "Business Revenue", type: "INCOME", systemKey: "business_revenue" },
  { code: "4900", name: "Other Income", type: "INCOME", systemKey: "other_income" },
  { code: "6000", name: "Operating Expenses", type: "EXPENSE" },
  { code: "6100", name: "Bank Fees", type: "EXPENSE" },
  { code: "6200", name: "Interest Expense", type: "EXPENSE", systemKey: "interest_expense" },
  { code: "6300", name: "Equipment Expense", type: "EXPENSE" },
  { code: "6400", name: "Taxes and Licenses", type: "EXPENSE" },
];

/** Id of the ledger account with the given system key. */
export async function accountIdByKey(db: Pick<PrismaClient, "ledgerAccount">, key: SystemKey): Promise<string> {
  const account = await db.ledgerAccount.findUniqueOrThrow({ where: { systemKey: key }, select: { id: true } });
  return account.id;
}

/**
 * Create any default accounts that are missing, matched by code.
 * Existing accounts are left unchanged, so the seed is safe to re-run.
 */
export async function seedChartOfAccounts(db: PrismaClient): Promise<void> {
  for (const account of DEFAULT_ACCOUNTS) {
    await db.ledgerAccount.upsert({ where: { code: account.code }, create: account, update: {} });
  }
}
