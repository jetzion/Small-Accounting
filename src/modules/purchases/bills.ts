import { z } from "zod";
import { Prisma, type PrismaClient, type VendorBill } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optionalText } from "@/lib/form";
import { money, sum } from "@/lib/money";
import type { Tx } from "@/modules/accounting/engine";
import { usableCategory } from "./categories";

/** A business rule refused the change, e.g. editing a bill that is open. */
export class BillError extends Error {}

const itemSchema = z.object({
  description: z.string().trim().min(1, "Describe the item.").max(500),
  categoryId: z.uuid("Choose a category."),
  amount: decimalText(2, "Enter an amount, e.g. 250 or 249.99.").refine((v) => money(v).greaterThan(0), "Amount must be more than 0."),
});

/** Bill form input. Amounts stay strings until converted to exact decimals. */
export const billSchema = z
  .object({
    vendorId: z.uuid("Choose a vendor."),
    billNumber: optionalText(100),
    billDate: isoDate,
    dueDate: isoDate,
    description: optionalText(500),
    notes: optionalText(2000),
    items: z.array(itemSchema).min(1, "Add at least one item."),
  })
  .superRefine((v, ctx) => {
    if (v.dueDate < v.billDate) ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date is before the bill date." });
  });

export type BillInput = z.output<typeof billSchema>;

function toRecord(input: BillInput) {
  const items = input.items.map((item, position) => ({ position, description: item.description, categoryId: item.categoryId, amount: money(item.amount) }));
  const { vendorId, billNumber, billDate, dueDate, description, notes } = input;
  return { bill: { vendorId, billNumber, billDate, dueDate, description, notes, total: sum(items.map((i) => i.amount)) }, items };
}

async function requireStatus(tx: Tx, id: string, status: VendorBill["status"], message: string) {
  const bill = await tx.vendorBill.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (bill.status !== status) throw new BillError(message);
  return bill;
}

/** Vendor active, and every item's category active. */
async function requireActive(tx: Tx, bill: { vendorId: string }, items: { categoryId: string }[]) {
  const vendor = await tx.vendor.findUnique({ where: { id: bill.vendorId } });
  if (!vendor || vendor.archivedAt) throw new BillError("Choose an active vendor.");
  const ids = [...new Set(items.map((i) => i.categoryId))];
  const active = await tx.expenseCategory.count({ where: { id: { in: ids }, ...usableCategory } });
  if (active !== ids.length) throw new BillError("Choose an active category for every item.");
}

/** Run a change, turning a duplicate vendor bill number into a BillError. */
async function inTransaction<T>(db: PrismaClient, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new BillError("This vendor already has a bill with that number.");
    throw e;
  }
}

export function createDraftBill(db: PrismaClient, input: BillInput, userId: string): Promise<VendorBill> {
  const { bill, items } = toRecord(input);
  return inTransaction(db, async (tx) => {
    await requireActive(tx, bill, items);
    const created = await tx.vendorBill.create({ data: { ...bill, items: { create: items } }, include: { items: true } });
    await audit(tx, { userId, action: "create", recordType: "vendor_bill", recordId: created.id, after: created });
    return created;
  });
}

export function updateDraftBill(db: PrismaClient, id: string, input: BillInput, userId: string): Promise<VendorBill> {
  const { bill, items } = toRecord(input);
  return inTransaction(db, async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft bills can be edited.");
    await requireActive(tx, bill, items);
    await tx.vendorBillItem.deleteMany({ where: { billId: id } });
    const after = await tx.vendorBill.update({ where: { id, status: "draft" }, data: { ...bill, items: { create: items } }, include: { items: true } });
    await audit(tx, { userId, action: "update", recordType: "vendor_bill", recordId: id, before, after });
    return after;
  });
}

export async function deleteDraftBill(db: PrismaClient, id: string, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft bills can be deleted; void an open bill instead.");
    await tx.vendorBill.delete({ where: { id, status: "draft" } });
    await audit(tx, { userId, action: "delete", recordType: "vendor_bill", recordId: id, before });
  });
}

/** Mark a draft as entered: it now counts in payables and can be paid. */
export async function openBill(db: PrismaClient, id: string, userId: string): Promise<VendorBill> {
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "This bill is already open.");
    const after = await tx.vendorBill.update({ where: { id, status: "draft" }, data: { status: "open", openedAt: new Date() } });
    await audit(tx, { userId, action: "update", recordType: "vendor_bill", recordId: id, before, after });
    return after;
  });
}

/** All bills, newest first, with vendor name and payments. */
export function listBills(db: PrismaClient) {
  return db.vendorBill.findMany({
    include: { vendor: { select: { name: true } }, payments: { include: { refunds: true } } },
    orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
  });
}
