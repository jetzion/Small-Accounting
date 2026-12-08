"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { gmailSender } from "@/lib/mailer";
import { requireSession } from "@/lib/session";
import { emailInvoice, invoiceEmailSchema } from "@/modules/sales/invoice-email";
import { InvoiceError } from "@/modules/sales/invoices";

export interface EmailInvoiceState {
  fieldErrors?: Record<string, string[] | undefined>;
  formError?: string;
  values?: Record<string, string>;
  sentTo?: string[];
}

const NOT_SET_UP = "Email is not set up. Add the Gmail settings (see DEPLOYMENT.md) to the app's environment.";

/** Email the invoice PDF to the addresses in the form. */
export async function emailInvoiceAction(id: string, _prev: EmailInvoiceState, formData: FormData): Promise<EmailInvoiceState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = invoiceEmailSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const send = gmailSender();
  if (!send) return { values, formError: NOT_SET_UP };
  try {
    await emailInvoice(prisma, send, z.uuid().parse(id), parsed.data, today(), user.id, parsed.data.ccMe ? [user.email] : []);
  } catch (e) {
    if (e instanceof InvoiceError) return { values, formError: e.message };
    console.error("Invoice email failed", e);
    return { values, formError: "Gmail did not accept the email. Check the Gmail settings and that the refresh token has not been revoked, then try again." };
  }
  refresh();
  return { sentTo: parsed.data.to };
}
