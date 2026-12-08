import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { SendMail } from "@/lib/mailer";
import { getSettings } from "@/modules/settings/settings";
import { InvoiceError } from "./invoices";
import { invoicePdfData, type InvoicePdfData } from "./pdf/invoice-data";
import { renderInvoicePdf } from "./pdf/render";

const MAX_RECIPIENTS = 5;

/** One or more addresses separated by commas, semicolons, or spaces. */
const recipients = z
  .string()
  .transform((s) => s.split(/[\s,;]+/).filter(Boolean))
  .pipe(z.array(z.email("Enter valid email addresses, separated by commas.")).min(1, "Enter the customer's email address.").max(MAX_RECIPIENTS, `Send to at most ${MAX_RECIPIENTS} addresses.`));

export const invoiceEmailSchema = z.object({
  to: recipients,
  subject: z.string().trim().min(1, "Enter a subject.").max(200),
  message: z.string().trim().min(1, "Enter a message.").max(5000),
  ccMe: z.literal("on").optional().transform(Boolean),
});
export type InvoiceEmail = z.infer<typeof invoiceEmailSchema>;

/** Subject and message the email form starts with. */
export function defaultInvoiceEmail(pdf: InvoicePdfData, greetingName: string): { subject: string; message: string } {
  const business = pdf.business.name;
  const balance = pdf.balance === "$0.00" ? " It is paid in full." : pdf.balance === pdf.total ? "" : ` The balance due is ${pdf.balance}.`;
  const lines = [
    `Hello ${greetingName},`,
    "",
    `Please find attached invoice ${pdf.title} for ${pdf.total}, due ${pdf.dueDate}.${balance}`,
    ...(pdf.paymentInstructions ? ["", pdf.paymentInstructions] : []),
    "",
    business ? `Thank you,\n${business}` : "Thank you.",
  ];
  return { subject: business ? `Invoice ${pdf.title} from ${business}` : `Invoice ${pdf.title}`, message: lines.join("\n") };
}

/** Sender name and reply-to address the invoice email uses. */
export function invoiceEmailSender(settings: { legalName: string | null; dbaName: string | null; email: string | null }) {
  return { fromName: settings.legalName || settings.dbaName || "Invoices", replyTo: settings.email ?? undefined };
}

/** Email a sent invoice with its PDF attached, copying `cc`; replies go to the business email. Recorded in the audit log once sent. */
export async function emailInvoice(db: PrismaClient, send: SendMail, id: string, input: InvoiceEmail, today: Date, userId: string, cc: string[] = []): Promise<void> {
  const invoice = await db.invoice.findUniqueOrThrow({ where: { id }, select: { number: true, status: true } });
  if (invoice.status === "draft") throw new InvoiceError("Mark the invoice as sent before emailing it.");
  if (invoice.status === "void") throw new InvoiceError("A void invoice cannot be emailed.");
  const [pdf, settings] = await Promise.all([invoicePdfData(db, id, today), getSettings(db)]);
  await send({
    ...invoiceEmailSender(settings),
    to: input.to,
    cc,
    subject: input.subject,
    text: input.message,
    attachments: [{ filename: `${invoice.number}.pdf`, content: await renderInvoicePdf(pdf), contentType: "application/pdf" }],
  });
  await audit(db, { userId, action: "email", recordType: "invoice", recordId: id, after: { to: input.to, cc, subject: input.subject } });
}

/** When and to whom the invoice was emailed, newest first. */
export async function invoiceEmails(db: PrismaClient, id: string) {
  const logs = await db.auditLog.findMany({ where: { recordType: "invoice", recordId: id, action: "email" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, after: true } });
  return logs.map((l) => {
    const after = l.after as { to: string[]; cc?: string[] };
    return { at: l.createdAt, to: after.to, cc: after.cc ?? [] };
  });
}
