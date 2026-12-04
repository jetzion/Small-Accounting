import { z } from "zod";
import type { Invoice, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { Tx } from "@/modules/accounting/engine";
import { getSettings } from "@/modules/settings/settings";
import { InvoiceError } from "./invoices";

export const invoiceNumberSchema = z.object({
  number: z.string().trim().min(1, "Enter the invoice number.").max(50, "Use at most 50 characters."),
});

/**
 * A number in this app's own form (PREFIX-NUMBER, e.g. INV-1050) moves the next invoice number past
 * it, so a later send cannot reuse it. Other forms cannot collide with sent numbers and change nothing.
 */
export async function reserveInvoiceNumber(tx: Tx, number: string, prefix: string): Promise<void> {
  const match = new RegExp(`^${prefix}-(\\d+)$`).exec(number);
  if (!match) return;
  await tx.$executeRaw`UPDATE business_settings SET next_invoice_number = GREATEST(next_invoice_number, ${Number(match[1]) + 1}) WHERE id = 1`;
}

/**
 * Overwrite a sent or void invoice's number. Administrators only; the number must not be used by
 * another invoice. Ledger entry memos keep the old number, as posted entries are never edited.
 */
export async function renumberInvoice(db: PrismaClient, id: string, number: string, user: { id: string; role: string }): Promise<Invoice> {
  if (user.role !== "admin") throw new InvoiceError("Only an administrator can change an invoice number.");
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.invoice.findUniqueOrThrow({ where: { id } });
    if (before.status === "draft") throw new InvoiceError("A draft gets its number when it is sent.");
    if (before.number === number) throw new InvoiceError("That is already this invoice's number.");
    if (await tx.invoice.findUnique({ where: { number } })) throw new InvoiceError(`Another invoice is already numbered ${number}.`);

    const after = await tx.invoice.update({ where: { id }, data: { number } });
    await reserveInvoiceNumber(tx, number, (await getSettings(tx)).invoicePrefix);
    await audit(tx, { userId: user.id, action: "update", recordType: "invoice", recordId: id, before, after, reason: `Renumbered from ${before.number} to ${number}` });
    return after;
  });
}
