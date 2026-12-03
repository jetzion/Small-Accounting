import { z } from "zod";
import { Prisma, type ExpenseCategory, type PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { optional, optionalText } from "@/lib/form";
import type { Tx } from "@/modules/accounting/engine";
import type { Table } from "@/lib/import-table";
import { planImport, type ImportContext, type ImportPlan, type Mapping } from "./category-import";

export class CategoryError extends Error {}

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(200),
  parentId: optional(z.uuid("Choose a parent category.")),
  description: optionalText(1000),
  ledgerAccountId: z.uuid("Choose an expense account."),
});

export type CategoryInput = z.output<typeof categorySchema>;

/** Where a category can be chosen: it is active, and so is its parent if it has one. */
export const usableCategory = { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] } satisfies Prisma.ExpenseCategoryWhereInput;

/** Same rule as `usableCategory`, for a category loaded with its parent. */
export const isUsable = (c: { isActive: boolean; parent: { isActive: boolean } | null }) => c.isActive && (c.parent?.isActive ?? true);

export type CategoryWithRelations = ExpenseCategory & { parent: ExpenseCategory | null; ledgerAccount: { code: string; name: string } };

/** Every category, parents first by name, each followed by its children. */
export async function listCategories(db: PrismaClient): Promise<CategoryWithRelations[]> {
  const all = await db.expenseCategory.findMany({
    include: { parent: true, ledgerAccount: { select: { code: true, name: true } } },
    orderBy: { name: "asc" },
  });
  return all.filter((c) => !c.parentId).flatMap((p) => [p, ...all.filter((c) => c.parentId === p.id)]);
}

/** Active expense accounts a category may map to. */
export function expenseAccounts(db: PrismaClient | Tx) {
  return db.ledgerAccount.findMany({ where: { type: "EXPENSE", isActive: true }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });
}

/** What an import is checked against. */
export async function importContext(db: PrismaClient | Tx): Promise<ImportContext> {
  const existing = await db.expenseCategory.findMany({ select: { name: true, parent: { select: { name: true } } } });
  return {
    existing: existing.map((c) => ({ name: c.name, parentName: c.parent?.name ?? null })),
    accounts: await expenseAccounts(db),
  };
}

const sameName = (name: string) => ({ equals: name, mode: "insensitive" as const });

/** Enforce the rules the database cannot: expense account, two levels, unique names ignoring case. */
async function check(tx: Tx, input: CategoryInput, id: string | null) {
  const account = await tx.ledgerAccount.findUnique({ where: { id: input.ledgerAccountId } });
  if (!account || account.type !== "EXPENSE" || !account.isActive) throw new CategoryError("Choose an active expense account.");
  if (input.parentId) {
    if (input.parentId === id) throw new CategoryError("A category cannot be its own parent.");
    const parent = await tx.expenseCategory.findUnique({ where: { id: input.parentId } });
    if (!parent || parent.parentId) throw new CategoryError("The parent must be a top-level category.");
    if (id && (await tx.expenseCategory.count({ where: { parentId: id } }))) {
      throw new CategoryError("This category has subcategories, so it cannot have a parent.");
    }
  }
  const clash = await tx.expenseCategory.findFirst({
    where: { parentId: input.parentId, name: sameName(input.name), ...(id ? { NOT: { id } } : {}) },
  });
  if (clash) throw new CategoryError(`"${clash.name}" already exists here.`);
}

/** Run a change, turning a unique-index race into a CategoryError. */
async function inTransaction<T>(db: PrismaClient, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new CategoryError("A category with this name already exists.");
    throw e;
  }
}

export function createCategory(db: PrismaClient, input: CategoryInput, userId: string): Promise<ExpenseCategory> {
  return inTransaction(db, async (tx) => {
    await check(tx, input, null);
    const category = await tx.expenseCategory.create({ data: input });
    await audit(tx, { userId, action: "create", recordType: "expense_category", recordId: category.id, after: category });
    return category;
  });
}

export function updateCategory(db: PrismaClient, id: string, input: CategoryInput, userId: string): Promise<ExpenseCategory> {
  return inTransaction(db, async (tx) => {
    const before = await tx.expenseCategory.findUniqueOrThrow({ where: { id } });
    await check(tx, input, id);
    const after = await tx.expenseCategory.update({ where: { id }, data: input });
    await audit(tx, { userId, action: "update", recordType: "expense_category", recordId: id, before, after });
    return after;
  });
}

/** Deactivate (hidden from pickers with its subcategories, kept on past records) or reactivate. Never deleted. */
export async function setCategoryActive(db: PrismaClient, id: string, isActive: boolean, userId: string): Promise<ExpenseCategory> {
  return db.$transaction(async (tx) => {
    const { parent, ...before } = await tx.expenseCategory.findUniqueOrThrow({ where: { id }, include: { parent: true } });
    if (isActive && parent && !parent.isActive) throw new CategoryError(`Reactivate its parent, ${parent.name}, first.`);
    const after = await tx.expenseCategory.update({ where: { id }, data: { isActive } });
    await audit(tx, { userId, action: "update", recordType: "expense_category", recordId: id, before, after });
    return after;
  });
}

/**
 * Check the file against the current categories and accounts, then create
 * everything in one transaction. With any error, nothing is created and the
 * plan comes back with its errors.
 */
export function importCategories(db: PrismaClient, table: Table, mapping: Mapping, defaultAccountId: string | null, userId: string, hasHeader = true): Promise<ImportPlan> {
  return inTransaction(db, async (tx) => {
    const plan = planImport(table, mapping, defaultAccountId, await importContext(tx), hasHeader);
    if (plan.errors.length) return plan;
    const parentIds = new Map(
      (await tx.expenseCategory.findMany({ where: { parentId: null } })).map((c) => [c.name.toLowerCase(), c.id]),
    );
    for (const { name, parentName, description, ledgerAccountId } of plan.categories) {
      const parentId = parentName ? parentIds.get(parentName.toLowerCase()) : null;
      if (parentId === undefined) throw new CategoryError(`Parent "${parentName}" was not found.`);
      const category = await tx.expenseCategory.create({ data: { name, parentId, description, ledgerAccountId } });
      if (!parentName) parentIds.set(name.toLowerCase(), category.id);
      await audit(tx, { userId, action: "create", recordType: "expense_category", recordId: category.id, after: category });
    }
    return plan;
  });
}
