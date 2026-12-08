import { z } from "zod";
import type { Invoice, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optionalText } from "@/lib/form";
import { money } from "@/lib/money";
import type { Tx } from "@/modules/accounting/engine";
import { getSettings } from "@/modules/settings/settings";
import { amountPaid } from "@/modules/accounting/paid";
import { optionalItemUnit } from "./item-units";
import { dueDateFor, formatInvoiceNumber, invoiceTotals, itemAmount } from "./invoice-math";

/** A business rule refused the change, e.g. editing an invoice that was sent. */
export class InvoiceError extends Error {}

const itemSchema = z.object({
  description: z.string().trim().min(1, "Describe the item.").max(500),
  quantity: decimalText(4, "Enter a quantity, e.g. 1 or 2.5.").refine((v) => money(v).greaterThan(0), "Quantity must be more than 0."),
  unitPrice: decimalText(4, "Enter a price, e.g. 95 or 95.50."),
  unit: optionalItemUnit,
});

/** Invoice form input. Amounts stay strings until converted to exact decimals. */
export const invoiceSchema = z
  .object({
    customerId: z.uuid("Choose a customer."),
    invoiceDate: isoDate,
    dueDate: isoDate,
    description: optionalText(500),
    discount: z.preprocess((v) => (v === "" ? "0" : v), decimalText(2, "Enter an amount, e.g. 50 or 49.99.")),
    notes: optionalText(2000),
    items: z.array(itemSchema).min(1, "Add at least one item."),
  })
  .superRefine((v, ctx) => {
    if (v.dueDate < v.invoiceDate) ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date is before the invoice date." });
    const { total } = invoiceTotals(
      v.items.map((i) => ({ quantity: money(i.quantity), unitPrice: money(i.unitPrice) })),
      money(v.discount),
    );
    if (total.isNegative()) ctx.addIssue({ code: "custom", path: ["discount"], message: "Discount is more than the subtotal." });
  });

export type InvoiceInput = z.output<typeof invoiceSchema>;

/** Invoice columns and item rows computed from the form input. */
function toRecord(input: InvoiceInput) {
  const items = input.items.map((item, position) => {
    const quantity = money(item.quantity);
    const unitPrice = money(item.unitPrice);
    return { position, description: item.description, quantity, unitPrice, unit: item.unit, amount: itemAmount(quantity, unitPrice) };
  });
  const discount = money(input.discount);
  const { total } = invoiceTotals(items, discount);
  const { customerId, invoiceDate, dueDate, description, notes } = input;
  return { invoice: { customerId, invoiceDate, dueDate, description, notes, discount, total }, items };
}

/** Load the invoice with its items; refuse with `message` unless it is in `status`. */
async function requireStatus(tx: Tx, id: string, status: Invoice["status"], message: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (invoice.status !== status) throw new InvoiceError(message);
  return invoice;
}

async function requireActiveCustomer(tx: Tx, customerId: string) {
  const customer = await tx.customer.findUnique({ where: { id: customerId } });
  if (!customer || customer.archivedAt) throw new InvoiceError("Choose an active customer.");
}

/** Insert a draft inside the caller's transaction. */
export async function insertDraft(tx: Tx, input: InvoiceInput, userId: string): Promise<Invoice> {
  const { invoice, items } = toRecord(input);
  await requireActiveCustomer(tx, invoice.customerId);
  const created = await tx.invoice.create({ data: { ...invoice, items: { create: items } }, include: { items: true } });
  await audit(tx, { userId, action: "create", recordType: "invoice", recordId: created.id, after: created });
  return created;
}

export function createDraft(db: PrismaClient, input: InvoiceInput, userId: string): Promise<Invoice> {
  return db.$transaction((tx) => insertDraft(tx, input, userId));
}

export async function updateDraft(db: PrismaClient, id: string, input: InvoiceInput, userId: string): Promise<Invoice> {
  const { invoice, items } = toRecord(input);
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft invoices can be edited.");
    if (invoice.customerId !== before.customerId) await requireActiveCustomer(tx, invoice.customerId);
    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
    const after = await tx.invoice.update({
      where: { id, status: "draft" },
      data: { ...invoice, items: { create: items } },
      include: { items: true },
    });
    await audit(tx, { userId, action: "update", recordType: "invoice", recordId: id, before, after });
    return after;
  });
}

export async function deleteDraft(db: PrismaClient, id: string, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "Only draft invoices can be deleted; void a sent invoice instead.");
    await tx.invoice.delete({ where: { id, status: "draft" } });
    await audit(tx, { userId, action: "delete", recordType: "invoice", recordId: id, before });
  });
}

/** Take the next invoice number. One atomic statement on the settings row, so concurrent sends never share a number. */
async function nextSequence(tx: Tx): Promise<number> {
  const [row] = await tx.$queryRaw<{ n: number }[]>`
    UPDATE business_settings SET next_invoice_number = next_invoice_number + 1 WHERE id = 1
    RETURNING next_invoice_number - 1 AS n`;
  return row.n;
}

/** Issue a draft: assign the next number and mark it sent. */
export async function sendInvoice(db: PrismaClient, id: string, userId: string): Promise<Invoice> {
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "draft", "This invoice was already sent.");
    const { invoicePrefix } = await getSettings(tx);
    const number = formatInvoiceNumber(invoicePrefix, await nextSequence(tx));
    // The status condition makes a second, concurrent send fail instead of renumbering.
    const after = await tx.invoice.update({ where: { id, status: "draft" }, data: { number, status: "sent", sentAt: new Date() } });
    await audit(tx, { userId, action: "update", recordType: "invoice", recordId: id, before, after });
    return after;
  });
}

/** Void a sent invoice. Net payments (including any paid before go-live) must be zero. Its timesheet hours become unbilled again. */
export async function voidInvoice(db: PrismaClient, id: string, reason: string, userId: string): Promise<Invoice> {
  if (!reason.trim()) throw new InvoiceError("Enter a reason for voiding.");
  return db.$transaction(async (tx) => {
    const before = await requireStatus(tx, id, "sent", "Only sent invoices can be voided; delete a draft instead.");
    const payments = await tx.customerPayment.findMany({ where: { invoiceId: id }, include: { refunds: true } });
    if (!amountPaid({ priorPaid: before.priorPaid, payments }).isZero()) throw new InvoiceError("This invoice has payments; it cannot be voided.");
    const after = await tx.invoice.update({
      where: { id, status: "sent" },
      data: { status: "void", voidedAt: new Date(), voidReason: reason.trim() },
    });
    await tx.timeEntry.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
    await audit(tx, { userId, action: "void", recordType: "invoice", recordId: id, before, after, reason: reason.trim() });
    return after;
  });
}

/** Copy an invoice's customer, items, and discount into a new draft dated `today`. */
export async function duplicateInvoice(db: PrismaClient, id: string, today: Date, userId: string): Promise<Invoice> {
  const source = await db.invoice.findUniqueOrThrow({ where: { id }, include: { items: true, customer: true } });
  const { defaultTermsDays } = await getSettings(db);
  return createDraft(
    db,
    {
      customerId: source.customerId,
      invoiceDate: today,
      dueDate: dueDateFor(today, source.customer.termsDays ?? defaultTermsDays),
      description: source.description,
      discount: source.discount.toFixed(2),
      notes: source.notes,
      items: source.items
        .sort((a, b) => a.position - b.position)
        .map((i) => ({ description: i.description, quantity: i.quantity.toString(), unitPrice: i.unitPrice.toString(), unit: i.unit })),
    },
    userId,
  );
}

/** All invoices, newest first, with customer name. */
export function listInvoices(db: PrismaClient) {
  return db.invoice.findMany({
    include: { customer: { select: { name: true } }, payments: { include: { refunds: true } } },
    orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
  });
}
