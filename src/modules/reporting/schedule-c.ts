import type { PrismaClient } from "@/generated/prisma/client";
import { Decimal, sum } from "@/lib/money";
import { PAID_BY_OWNER_LABEL } from "@/modules/purchases/paid-by-owner";
import { expenseLines, type ExpenseLine } from "./expense-lines";
import { incomeLines } from "./income-lines";

/** One top-level expense category, split by who paid. */
export interface ScheduleCRow {
  category: string;
  /** Paid from the business's own accounts and cards. */
  business: Decimal;
  /** Paid by the owner personally. */
  owner: Decimal;
}

export interface ScheduleC {
  rows: ScheduleCRow[];
  totalBusiness: Decimal;
  totalOwner: Decimal;
  /** Both expense columns together. */
  totalExpenses: Decimal;
  income: Decimal;
  /** Income less all expenses, whoever paid them. */
  net: Decimal;
}

/** The top-level name of a "Parent > Child" category label. */
const topLevel = (category: string) => category.split(" > ")[0];

/** Expenses by top-level category and payer, with income and net. Categories with nothing in either column are left out. */
export function summarizeScheduleC(lines: Pick<ExpenseLine, "amount" | "category" | "paidFrom">[], income: Decimal): ScheduleC {
  const byName = new Map<string, ScheduleCRow>();
  for (const l of lines) {
    const name = topLevel(l.category);
    const row = byName.get(name) ?? { category: name, business: new Decimal(0), owner: new Decimal(0) };
    if (l.paidFrom === PAID_BY_OWNER_LABEL) row.owner = row.owner.plus(l.amount);
    else row.business = row.business.plus(l.amount);
    byName.set(name, row);
  }
  const rows = [...byName.values()].filter((r) => !r.business.isZero() || !r.owner.isZero()).sort((a, b) => a.category.localeCompare(b.category));
  const totalBusiness = sum(rows.map((r) => r.business));
  const totalOwner = sum(rows.map((r) => r.owner));
  const totalExpenses = totalBusiness.plus(totalOwner);
  return { rows, totalBusiness, totalOwner, totalExpenses, income, net: income.minus(totalExpenses) };
}

/** The Schedule C summary for [from, to] on a cash basis: top-level categories with expenses, by payer, and income received. */
export async function scheduleC(db: PrismaClient, from: Date, to: Date): Promise<ScheduleC> {
  const [lines, income] = await Promise.all([expenseLines(db, from, to), incomeLines(db, from, to)]);
  return summarizeScheduleC(lines, sum(income.map((l) => l.amount)));
}
