import { z } from "zod";
import type { Expense, Prisma, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optional, optionalText } from "@/lib/form";
import { money, type Decimal } from "@/lib/money";
import { expenseLines } from "@/modules/accounting/document-rules";
import { accountIdByKey } from "@/modules/accounting/chart";
import { assertPeriodOpen, post, reverse, type Tx } from "@/modules/accounting/engine";
import { PAYING_KINDS } from "@/modules/banking/kinds";
import { usableCategory } from "./categories";
import { PAID_BY_OWNER } from "./paid-by-owner";

/** A business rule refused the change, e.g. editing a posted expense. */
export class ExpenseError extends Error {}

export const expenseSchema = z.object({
  expenseDate: isoDate,
  vendorId: optional(z.uuid("Choose a vendor.")),
  description: z.string().trim().min(1, "Describe the expense.").max(500),
  categoryId: z.uuid("Choose a category."),
  amount: decimalText(2, "Enter an amount, e.g. 250 or 249.99.").refine((v) => money(v).greaterThan(0), "Amount must be more than 0."),
  method: z.enum(["cash", "check", "ach", "wire", "card", "other"], "Choose a method."),
  // "owner" (paid by the owner personally) is stored as no account.
  bankAccountId: z.union([z.literal(PAID_BY_OWNER).transform(() => null), z.uuid("Choose the account it was paid from.")]),
  reference: optionalText(100),
  notes: optionalText(2000),
});

export const expenseVoidSchema = z.object({
  date: isoDate,
  reason: z.string().trim().min(1, "Enter a reason for voiding.").max(500),
});

export type ExpenseInput = z.output<typeof expenseSchema>;
export type ExpenseVoidInput = z.output<typeof expenseVoidSchema>;

const toRecord = (input: ExpenseInput) => ({ ...input, amount: money(input.amount) });

/** Lock the expense row for the rest of the transaction and load it with its refunds. */
export async function lockExpense(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM expenses WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.expense.findUniqueOrThrow({ where: { id }, include: { refunds: true } });
}

async function requireStatus(tx: Tx, id: string, status: Expense["status"], message: string) {
  const expense = await lockExpense(tx, id);
  if (expense.status !== status) throw new ExpenseError(message);
  return expense;
}

/**
 * Vendor (if any) and category active; paid from an active account that is not a loan, or by the owner.
 * Returns the two ledger accounts: an owner-paid expense credits Owner Contributions.
 */
async function requireActive(tx: Tx, expense: { vendorId: string | null; categoryId: string; bankAccountId: string | null }) {
  if (expense.vendorId) {
    const vendor = await tx.vendor.findUnique({ where: { id: expense.vendorId } });
    if (!vendor || vendor.archivedAt) throw new ExpenseError("Choose an active vendor.");
  }
  const category = await tx.expenseCategory.findFirst({ where: { id: expense.categoryId, ...usableCategory } });
  if (!category) throw new ExpenseError("Choose an active category.");
  if (!expense.bankAccountId) {
    return { expenseAccountId: category.ledgerAccountId, categoryId: category.id, paidFromAccountId: await accountIdByKey(tx, "owner_contributions") };
  }
  const account = await tx.bankAccount.findUnique({ where: { id: expense.bankAccountId } });
  if (!account || !account.isActive || !PAYING_KINDS.includes(account.kind)) {
    throw new ExpenseError("Choose an active bank, cash, or credit card account.");
  }
  return { expenseAccountId: category.ledgerAccountId, categoryId: category.id, paidFromAccountId: account.ledgerAccountId };
}

/** The expense's entry: the category's expense account is debited and the paying account (or Owner Contributions) credited on the expense date. */
async function postEntry(tx: Tx, expense: Expense, userId: string) {
  const accounts = await requireActive(tx, expense);
  await post(tx, {
    date: expense.expenseDate,
    memo: `Expense: ${expense.description}`,
    sourceType: "expense",
    sourceId: expense.id,
    createdById: userId,
    lines: expenseLines({ amount: expense.amount, ...accounts }),
  });
}

/** Post a locked draft. */
async function postLocked(tx: Tx, before: Expense, userId: string): Promise<Expense> {
  await postEntry(tx, before, userId);
  const after = await tx.expense.update({ where: { id: before.id }, data: { status: "posted", postedAt: new Date() } });
  await audit(tx, { userId, action: "update", recordType: "expense", recordId: before.id, before, after });
  return after;
}

/** Save a new expense as a draft, or post it at once when `andPost`. */
export function createExpense(db: PrismaClient, input: ExpenseInput, andPost: boolean, userId: string): Promise<Expense> {
  return db.$transaction((tx) => createExpenseIn(tx, input, andPost, userId));
}

/** createExpense inside the caller's transaction. */
export async function createExpenseIn(tx: Tx, input: ExpenseInput, andPost: boolean, userId: string): Promise<Expense> {
  await requireActive(tx, input);
  const created = await tx.expense.create({ data: toRecord(input) });
  await audit(tx, { userId, action: "create", recordType: "expense", recordId: created.id, after: created });
  return andPost ? postLocked(tx, created, userId) : created;
}

/** Change a draft, and post it when `andPost`. */
export function updateDraftExpense(db: PrismaClient, id: string, input: ExpenseInput, andPost: boolean, userId: string): Promise<Expense> {
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft expenses can be edited.");
    await requireActive(tx, input);
    const after = await tx.expense.update({ where: { id }, data: toRecord(input) });
    await audit(tx, { userId, action: "update", recordType: "expense", recordId: id, before, after });
    return andPost ? postLocked(tx, after, userId) : after;
  });
}

export async function deleteDraftExpense(db: PrismaClient, id: string, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft expenses can be deleted; void a posted one instead.");
    await tx.expense.delete({ where: { id } });
    await audit(tx, { userId, action: "delete", recordType: "expense", recordId: id, before });
  });
}

export function postExpense(db: PrismaClient, id: string, userId: string): Promise<Expense> {
  return db.$transaction(async (tx) => postLocked(tx, await requireStatus(tx, id, "draft", "This expense was already posted."), userId));
}

/** Void a posted expense by reversing its entry on `date`. The record is kept. */
export function voidExpense(db: PrismaClient, id: string, input: ExpenseVoidInput, userId: string): Promise<Expense> {
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "posted", "Only posted expenses can be voided; delete a draft instead.");
    if (before.refunds.some((r) => !r.voidedAt)) throw new ExpenseError("Void this expense's refunds first.");
    const entry = await tx.journalEntry.findFirstOrThrow({ where: { sourceType: "expense", sourceId: id, reversesId: null } });
    await reverse(tx, entry.id, input.date, input.reason, userId);
    const after = await tx.expense.update({ where: { id }, data: { status: "void", voidedAt: new Date(), voidReason: input.reason } });
    await audit(tx, { userId, action: "void", recordType: "expense", recordId: id, before, after, reason: input.reason });
    return after;
  });
}

/** The expense's ledger entries (its posting and any reversal), refused if any is in closed books. */
async function openEntries(tx: Tx, id: string) {
  const entries = await tx.journalEntry.findMany({ where: { sourceType: "expense", sourceId: id }, include: { lines: true } });
  for (const e of entries) await assertPeriodOpen(tx, e.date);
  return entries;
}

/** Remove entries, reversals first (they point to the entry they reverse). */
async function removeEntries(tx: Tx, entries: { id: string; reversesId: string | null }[]) {
  const ids = (list: typeof entries) => list.map((e) => e.id);
  await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: ids(entries) } } });
  await tx.journalEntry.deleteMany({ where: { id: { in: ids(entries.filter((e) => e.reversesId)) } } });
  await tx.journalEntry.deleteMany({ where: { id: { in: ids(entries.filter((e) => !e.reversesId)) } } });
}

/**
 * Correct a posted expense in place: the record is changed and its ledger entry replaced with one for
 * the new values. An exception to "posted entries are never edited"; the audit log keeps the old
 * record and entry. Refused with refunds that are not void, or when the old or new date is in closed books.
 */
export function correctPostedExpense(db: PrismaClient, id: string, input: ExpenseInput, userId: string): Promise<Expense> {
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "posted", "Only posted expenses can be corrected.");
    if (before.refunds.some((r) => !r.voidedAt)) throw new ExpenseError("This expense has refunds; void them first.");
    const entries = await openEntries(tx, id);
    await removeEntries(tx, entries);
    const after = await tx.expense.update({ where: { id }, data: toRecord(input) });
    await postEntry(tx, after, userId);
    await audit(tx, { userId, action: "update", recordType: "expense", recordId: id, before: { expense: before, entries }, after, reason: "Corrected" });
    return after;
  });
}

/**
 * Delete a posted or voided expense entered by mistake, with its ledger entries, as if never entered.
 * Administrators only; refused with refunds or entries in closed books. Receipts are detached and
 * kept; the audit log keeps a copy. Drafts use deleteDraftExpense.
 */
export async function deletePostedExpense(db: PrismaClient, id: string, user: { id: string; role: string }): Promise<void> {
  if (user.role !== "admin") throw new ExpenseError("Only an administrator can delete a posted expense.");
  await db.$transaction(async (tx) => {
    const before = await lockExpense(tx, id);
    if (before.status === "draft") throw new ExpenseError("This is a draft; delete it as a draft.");
    if (before.refunds.length > 0) throw new ExpenseError("This expense has refunds, so it cannot be deleted. Void it instead.");
    const entries = await openEntries(tx, id);
    await removeEntries(tx, entries);
    await tx.expense.delete({ where: { id } });
    await audit(tx, { userId: user.id, action: "delete", recordType: "expense", recordId: id, before: { expense: before, entries }, reason: "Entered by mistake" });
  });
}

/** Copy an expense into a new draft dated `today`. */
export async function duplicateExpense(db: PrismaClient, id: string, today: Date, userId: string): Promise<Expense> {
  const source = await db.expense.findUniqueOrThrow({ where: { id } });
  const { vendorId, description, categoryId, amount, method, bankAccountId, reference, notes } = source;
  return db.$transaction(async (tx) => {
    const created = await tx.expense.create({ data: { expenseDate: today, vendorId, description, categoryId, amount, method, bankAccountId, reference, notes } });
    await audit(tx, { userId, action: "create", recordType: "expense", recordId: created.id, after: created });
    return created;
  });
}

/** Other expenses, not void, with the same vendor (or both without one), date, and amount. */
export function possibleDuplicates(db: PrismaClient, e: { vendorId: string | null; expenseDate: Date; amount: Decimal }, excludeId: string | null) {
  return db.expense.findMany({
    where: {
      vendorId: e.vendorId,
      expenseDate: e.expenseDate,
      amount: e.amount,
      status: { not: "void" },
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
}

export interface ExpenseFilter {
  from?: Date;
  to?: Date;
  vendorId?: string;
  /** A top-level category includes its subcategories. */
  categoryId?: string;
  /** An account id, or null for expenses paid by the owner. */
  bankAccountId?: string | null;
  /** Text in the description, reference, or notes. */
  q?: string;
}

/** Expenses matching the filter, newest first, with vendor, category, and account names. */
export function listExpenses(db: PrismaClient, f: ExpenseFilter = {}) {
  const text = (field: "description" | "reference" | "notes"): Prisma.ExpenseWhereInput => ({ [field]: { contains: f.q, mode: "insensitive" } });
  return db.expense.findMany({
    where: {
      expenseDate: { gte: f.from, lte: f.to },
      vendorId: f.vendorId,
      bankAccountId: f.bankAccountId,
      ...(f.categoryId ? { OR: [{ categoryId: f.categoryId }, { category: { parentId: f.categoryId } }] } : {}),
      ...(f.q ? { AND: [{ OR: [text("description"), text("reference"), text("notes")] }] } : {}),
    },
    include: {
      vendor: { select: { name: true } },
      category: { select: { name: true, parent: { select: { name: true } } } },
      bankAccount: { select: { name: true } },
    },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
  });
}
