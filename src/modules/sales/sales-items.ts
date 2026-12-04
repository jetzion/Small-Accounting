import { z } from "zod";
import { Prisma, type PrismaClient, type SalesItem } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, optionalText } from "@/lib/form";
import { money } from "@/lib/money";

/** A sales item could not be saved, e.g. its name is taken. */
export class SalesItemError extends Error {}

/** Item form input: a product or service, its description, unit price, and default units. */
export const salesItemSchema = z.object({
  name: z.string().trim().min(1, "Enter the product or service.").max(200),
  description: optionalText(500),
  unitPrice: decimalText(4, "Enter a price, e.g. 95 or 95.50."),
  units: decimalText(4, "Enter units, e.g. 1 or 2.5.").refine((v) => money(v).greaterThan(0), "Units must be more than 0."),
});

export type SalesItemInput = z.output<typeof salesItemSchema>;

/** Active items by name; archived ones only when asked. */
export function listSalesItems(db: PrismaClient, opts: { includeArchived?: boolean } = {}): Promise<SalesItem[]> {
  return db.salesItem.findMany({ where: opts.includeArchived ? {} : { archivedAt: null }, orderBy: { name: "asc" } });
}

/** Run a write, turning a duplicate name into a message. */
async function uniqueName<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new SalesItemError(`There is already an item named ${name}.`);
    throw e;
  }
}

export function createSalesItem(db: PrismaClient, input: SalesItemInput, userId: string): Promise<SalesItem> {
  return uniqueName(input.name, () =>
    db.$transaction(async (tx) => {
      const item = await tx.salesItem.create({ data: input });
      await audit(tx, { userId, action: "create", recordType: "sales_item", recordId: item.id, after: item });
      return item;
    }),
  );
}

/** Changes apply to new invoice lines only; lines already written keep their own copy. */
export function updateSalesItem(db: PrismaClient, id: string, input: SalesItemInput, userId: string): Promise<SalesItem> {
  return uniqueName(input.name, () =>
    db.$transaction(async (tx) => {
      const before = await tx.salesItem.findUniqueOrThrow({ where: { id } });
      const after = await tx.salesItem.update({ where: { id }, data: input });
      await audit(tx, { userId, action: "update", recordType: "sales_item", recordId: id, before, after });
      return after;
    }),
  );
}

/** Archive (archived = true) or restore an item. Items are never deleted. */
export async function setSalesItemArchived(db: PrismaClient, id: string, archived: boolean, userId: string): Promise<SalesItem> {
  return db.$transaction(async (tx) => {
    const before = await tx.salesItem.findUniqueOrThrow({ where: { id } });
    const after = await tx.salesItem.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, { userId, action: "update", recordType: "sales_item", recordId: id, before, after });
    return after;
  });
}
