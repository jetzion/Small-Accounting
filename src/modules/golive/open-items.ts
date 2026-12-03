import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { Table } from "@/lib/import-table";
import { money } from "@/lib/money";
import type { Tx } from "@/modules/accounting/engine";
import { usableCategory } from "@/modules/purchases/categories";
import { getSettings } from "@/modules/settings/settings";
import { planOpenItems, type OpenItemContext, type OpenItemKind, type OpenItemMapping, type OpenItemPlan, type PlannedOpenItem } from "./open-items-import";

export class OpenItemError extends Error {}

const REASON = "Open item imported at go-live";

/** What an open-items file is checked against. */
export async function openItemContext(db: PrismaClient | Tx, kind: OpenItemKind): Promise<OpenItemContext> {
  const { defaultTermsDays } = await getSettings(db);
  const select = { id: true, name: true, termsDays: true };
  if (kind === "invoice") {
    const [parties, invoices] = await Promise.all([
      db.customer.findMany({ where: { archivedAt: null }, select }),
      db.invoice.findMany({ where: { number: { not: null } }, select: { number: true } }),
    ]);
    return { kind, parties, defaultTermsDays, categories: [], existingNumbers: invoices.map((i) => i.number!), existingUnnumbered: [] };
  }
  const [parties, categories, bills] = await Promise.all([
    db.vendor.findMany({ where: { archivedAt: null }, select }),
    db.expenseCategory.findMany({ where: usableCategory, include: { parent: { select: { name: true } } } }),
    db.vendorBill.findMany({ select: { vendorId: true, billNumber: true, billDate: true, total: true } }),
  ]);
  return {
    kind,
    parties,
    defaultTermsDays,
    categories: categories.map((c) => ({ id: c.id, name: c.name, label: c.parent ? `${c.parent.name} > ${c.name}` : c.name })),
    existingNumbers: bills.filter((b) => b.billNumber).map((b) => `${b.vendorId}/${b.billNumber}`),
    existingUnnumbered: bills
      .filter((b) => !b.billNumber)
      .map((b) => `${b.vendorId}/${b.billDate.toISOString().slice(0, 10)}/${b.total.toFixed(2)}`),
  };
}

/** One line holding the whole total; the original line items are not needed for cash-basis posting. */
const lineDescription = (item: PlannedOpenItem) => item.description ?? "Balance at go-live";

async function createInvoice(tx: Tx, item: PlannedOpenItem, prefix: string, userId: string) {
  const total = money(item.total);
  const invoice = await tx.invoice.create({
    data: {
      number: item.number,
      customerId: item.partyId,
      invoiceDate: new Date(item.date),
      dueDate: new Date(item.dueDate),
      description: item.description,
      total,
      priorPaid: money(item.paid),
      status: "sent",
      sentAt: new Date(),
      items: { create: [{ position: 0, description: lineDescription(item), quantity: 1, unitPrice: total, amount: total }] },
    },
  });
  await reserveNumber(tx, item.number!, prefix);
  await audit(tx, { userId, action: "create", recordType: "invoice", recordId: invoice.id, after: invoice, reason: REASON });
}

/** An imported number in this app's own format moves that year's sequence past it, so a later send cannot reuse it. */
async function reserveNumber(tx: Tx, number: string, prefix: string) {
  const match = new RegExp(`^${prefix}-(\\d{4})-(\\d+)$`).exec(number);
  if (!match) return;
  const [year, n] = [Number(match[1]), Number(match[2])];
  await tx.$executeRaw`
    INSERT INTO invoice_sequences (year, next_number) VALUES (${year}, ${n + 1})
    ON CONFLICT (year) DO UPDATE SET next_number = GREATEST(invoice_sequences.next_number, EXCLUDED.next_number)`;
}

async function createBill(tx: Tx, item: PlannedOpenItem, userId: string) {
  const total = money(item.total);
  const bill = await tx.vendorBill.create({
    data: {
      vendorId: item.partyId,
      billNumber: item.number,
      billDate: new Date(item.date),
      dueDate: new Date(item.dueDate),
      description: item.description,
      total,
      priorPaid: money(item.paid),
      status: "open",
      openedAt: new Date(),
      items: { create: [{ position: 0, description: lineDescription(item), categoryId: item.categoryId!, amount: total }] },
    },
  });
  await audit(tx, { userId, action: "create", recordType: "vendor_bill", recordId: bill.id, after: bill, reason: REASON });
}

/**
 * Check the file against current records, then create every open item in one
 * transaction: sent invoices or open bills carrying the amount already paid.
 * No journal entries are posted. With any error nothing is created.
 */
export async function importOpenItems(
  db: PrismaClient,
  kind: OpenItemKind,
  table: Table,
  mapping: OpenItemMapping,
  defaultCategoryId: string | null,
  userId: string,
): Promise<OpenItemPlan> {
  try {
    return await db.$transaction(async (tx) => {
      // One import at a time, so a file submitted twice is checked against the first.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('open-items-import'))`;
      const plan = planOpenItems(table, mapping, defaultCategoryId, await openItemContext(tx, kind));
      if (plan.errors.length) return plan;
      const { invoicePrefix } = await getSettings(tx);
      for (const item of plan.items) {
        if (kind === "invoice") await createInvoice(tx, item, invoicePrefix, userId);
        else await createBill(tx, item, userId);
      }
      return plan;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new OpenItemError("A number in the file was used while importing. Check the list and try again.");
    }
    throw e;
  }
}
