import type { AccountType, PrismaClient } from "@/generated/prisma/client";
import { Decimal, sum } from "@/lib/money";

export interface ReportRow {
  accountId: string;
  code: string;
  name: string;
  /** Balance in the account type's normal direction (debit for assets and expenses). */
  amount: Decimal;
}

interface AccountTotals {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  debit: Decimal;
  credit: Decimal;
}

const DEBIT_NORMAL: AccountType[] = ["ASSET", "EXPENSE"];

/** One expense category's share of an expense account. categoryId null: lines with no category. */
export interface CategoryRow {
  categoryId: string | null;
  /** "Parent > Child" for a subcategory; "Uncategorized" when there is none. */
  name: string;
  amount: Decimal;
}

export interface ExpenseRow extends ReportRow {
  categories: CategoryRow[];
}

/** Debit and credit totals per account for entries dated within [from, to] (both inclusive). */
async function accountTotals(db: PrismaClient, to: Date, from?: Date): Promise<AccountTotals[]> {
  const groups = await db.journalEntryLine.groupBy({
    by: ["ledgerAccountId"],
    where: { journalEntry: { date: { gte: from, lte: to } } },
    _sum: { debit: true, credit: true },
  });
  const accounts = await db.ledgerAccount.findMany({ where: { id: { in: groups.map((g) => g.ledgerAccountId) } } });
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return groups
    .map((g) => {
      const account = byId.get(g.ledgerAccountId)!;
      return {
        accountId: account.id,
        code: account.code,
        name: account.name,
        type: account.type,
        debit: g._sum.debit ?? new Decimal(0),
        credit: g._sum.credit ?? new Decimal(0),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Rows of one account type, signed in its normal direction, omitting zero balances. */
function rowsOf(totals: AccountTotals[], type: AccountType): ReportRow[] {
  return totals
    .filter((t) => t.type === type)
    .map((t) => ({
      accountId: t.accountId,
      code: t.code,
      name: t.name,
      amount: DEBIT_NORMAL.includes(type) ? t.debit.minus(t.credit) : t.credit.minus(t.debit),
    }))
    .filter((r) => !r.amount.isZero());
}

/** Expense amounts per account and category within [from, to], names sorted, Uncategorized last, zeros omitted. */
async function categoryTotals(db: PrismaClient, to: Date, from?: Date): Promise<Map<string, CategoryRow[]>> {
  const groups = await db.journalEntryLine.groupBy({
    by: ["ledgerAccountId", "categoryId"],
    where: { ledgerAccount: { type: "EXPENSE" }, journalEntry: { date: { gte: from, lte: to } } },
    _sum: { debit: true, credit: true },
  });
  const ids = groups.flatMap((g) => (g.categoryId ? [g.categoryId] : []));
  const categories = await db.expenseCategory.findMany({ where: { id: { in: ids } }, include: { parent: { select: { name: true } } } });
  const names = new Map(categories.map((c) => [c.id, c.parent ? `${c.parent.name} > ${c.name}` : c.name]));
  const byAccount = new Map<string, CategoryRow[]>();
  for (const g of groups) {
    const amount = (g._sum.debit ?? new Decimal(0)).minus(g._sum.credit ?? new Decimal(0));
    if (amount.isZero()) continue;
    const row = { categoryId: g.categoryId, name: g.categoryId ? names.get(g.categoryId)! : "Uncategorized", amount };
    byAccount.set(g.ledgerAccountId, [...(byAccount.get(g.ledgerAccountId) ?? []), row]);
  }
  const uncategorized = (r: CategoryRow) => (r.categoryId ? 0 : 1);
  for (const rows of byAccount.values()) rows.sort((a, b) => uncategorized(a) - uncategorized(b) || a.name.localeCompare(b.name));
  return byAccount;
}

const total = (rows: ReportRow[]) => sum(rows.map((r) => r.amount));

/** The day before `date` (both UTC midnight). */
const dayBefore = (date: Date) => new Date(date.getTime() - 86_400_000);

/** January 1 of the fiscal (calendar) year containing `date`. */
const fiscalYearStart = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), 0, 1));

export interface TrialBalance {
  rows: (AccountTotals & { balance: Decimal })[];
  totalDebits: Decimal;
  totalCredits: Decimal;
}

/** Every account's net debit/credit through `asOf`. Debits always equal credits. */
export async function trialBalance(db: PrismaClient, asOf: Date): Promise<TrialBalance> {
  const totals = await accountTotals(db, asOf);
  return {
    rows: totals.map((t) => ({ ...t, balance: t.debit.minus(t.credit) })),
    totalDebits: sum(totals.map((t) => t.debit)),
    totalCredits: sum(totals.map((t) => t.credit)),
  };
}

export interface ProfitAndLoss {
  income: ReportRow[];
  /** By expense account, each with its categories. */
  expenses: ExpenseRow[];
  totalIncome: Decimal;
  totalExpenses: Decimal;
  netIncome: Decimal;
}

/** Cash-basis Profit & Loss for entries dated within [from, to]. */
export async function profitAndLoss(db: PrismaClient, from: Date | undefined, to: Date): Promise<ProfitAndLoss> {
  const [totals, byCategory] = await Promise.all([accountTotals(db, to, from), categoryTotals(db, to, from)]);
  const income = rowsOf(totals, "INCOME");
  const expenses = rowsOf(totals, "EXPENSE").map((r) => ({ ...r, categories: byCategory.get(r.accountId) ?? [] }));
  return {
    income,
    expenses,
    totalIncome: total(income),
    totalExpenses: total(expenses),
    netIncome: total(income).minus(total(expenses)),
  };
}

/** Balance Sheet sections for assets and liabilities, from the money account behind each ledger account. */
export type BalanceGroup = "cash" | "other_assets" | "credit_cards" | "loans_other";

export const BALANCE_GROUPS: Record<BalanceGroup, string> = {
  cash: "Cash and bank",
  other_assets: "Other assets",
  credit_cards: "Credit cards",
  loans_other: "Loans and other liabilities",
};

export interface BalanceRow extends ReportRow {
  group: BalanceGroup;
  /** The money account that owns this ledger account, if any. */
  bankAccountId: string | null;
}

const CASH_KINDS = new Set(["checking", "savings", "cash"]);

/** Checking, savings, and cash are cash and bank; credit cards are their own group; the rest are other assets or loans and other liabilities. */
async function withGroups(db: PrismaClient, rows: ReportRow[], type: "ASSET" | "LIABILITY"): Promise<BalanceRow[]> {
  const banks = await db.bankAccount.findMany({ where: { ledgerAccountId: { in: rows.map((r) => r.accountId) } }, select: { id: true, kind: true, ledgerAccountId: true } });
  const byLedger = new Map(banks.map((b) => [b.ledgerAccountId, b]));
  return rows.map((r) => {
    const bank = byLedger.get(r.accountId);
    const group: BalanceGroup =
      type === "ASSET" ? (bank && CASH_KINDS.has(bank.kind) ? "cash" : "other_assets") : bank?.kind === "credit_card" ? "credit_cards" : "loans_other";
    return { ...r, group, bankAccountId: bank?.id ?? null };
  });
}

export interface BalanceSheet {
  assets: BalanceRow[];
  liabilities: BalanceRow[];
  equity: ReportRow[];
  /** Net income of all fiscal years before the one containing `asOf`. */
  retainedEarnings: Decimal;
  /** Net income from January 1 through `asOf`. */
  currentYearNetIncome: Decimal;
  totalAssets: Decimal;
  totalLiabilities: Decimal;
  totalEquity: Decimal;
}

/** Cash-basis Balance Sheet as of `asOf`. Total assets = total liabilities + total equity. */
export async function balanceSheet(db: PrismaClient, asOf: Date): Promise<BalanceSheet> {
  const totals = await accountTotals(db, asOf);
  const assets = await withGroups(db, rowsOf(totals, "ASSET"), "ASSET");
  const liabilities = await withGroups(db, rowsOf(totals, "LIABILITY"), "LIABILITY");
  const equity = rowsOf(totals, "EQUITY");

  const yearStart = fiscalYearStart(asOf);
  const retainedEarnings = (await profitAndLoss(db, undefined, dayBefore(yearStart))).netIncome;
  const currentYearNetIncome = (await profitAndLoss(db, yearStart, asOf)).netIncome;

  return {
    assets,
    liabilities,
    equity,
    retainedEarnings,
    currentYearNetIncome,
    totalAssets: total(assets),
    totalLiabilities: total(liabilities),
    totalEquity: total(equity).plus(retainedEarnings).plus(currentYearNetIncome),
  };
}
