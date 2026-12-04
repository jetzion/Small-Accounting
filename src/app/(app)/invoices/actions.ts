"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { itemFormErrors, parseItems, type ItemFormErrors } from "@/lib/item-form";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { invoiceNumberSchema, renumberInvoice } from "@/modules/sales/invoice-number";
import {
  createDraft,
  deleteDraft,
  duplicateInvoice,
  InvoiceError,
  invoiceSchema,
  sendInvoice,
  updateDraft,
  voidInvoice,
} from "@/modules/sales/invoices";

export interface InvoiceFormState extends ItemFormErrors {
  formError?: string;
}

/** Save a draft (id null creates one). Items arrive as JSON in the `items` field. */
export async function saveInvoice(id: string | null, _prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const { user } = await requireSession();
  const parsed = invoiceSchema.safeParse({ ...Object.fromEntries(formData), items: parseItems(formData.get("items")) });
  if (!parsed.success) return itemFormErrors(parsed.error);
  let invoiceId: string;
  try {
    invoiceId = id
      ? (await updateDraft(prisma, z.uuid().parse(id), parsed.data, user.id)).id
      : (await createDraft(prisma, parsed.data, user.id)).id;
  } catch (e) {
    if (e instanceof InvoiceError) return { formError: e.message };
    throw e;
  }
  redirect(`/invoices/${invoiceId}`);
}

export interface InvoiceActionState {
  error?: string;
}

/** Run a status change; business-rule refusals come back as a message. */
async function attempt(change: () => Promise<unknown>): Promise<InvoiceActionState | undefined> {
  try {
    await change();
  } catch (e) {
    if (e instanceof InvoiceError) return { error: e.message };
    throw e;
  }
}

export async function sendInvoiceAction(id: string): Promise<InvoiceActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => sendInvoice(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect(`/invoices/${id}`);
}

export async function deleteInvoiceAction(id: string): Promise<InvoiceActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => deleteDraft(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect("/invoices");
}

export async function voidInvoiceAction(id: string, _prev: InvoiceActionState, formData: FormData): Promise<InvoiceActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => voidInvoice(prisma, z.uuid().parse(id), String(formData.get("reason") ?? ""), user.id));
  if (refused) return refused;
  redirect(`/invoices/${id}`);
}

export async function duplicateInvoiceAction(id: string): Promise<void> {
  const { user } = await requireSession();
  const copy = await duplicateInvoice(prisma, z.uuid().parse(id), today(), user.id);
  redirect(`/invoices/${copy.id}/edit`);
}

/** Overwrite a sent or void invoice's number (administrators only); the rules are in renumberInvoice. */
export async function renumberInvoiceAction(id: string, _prev: InvoiceActionState, formData: FormData): Promise<InvoiceActionState> {
  const { user } = await requireSession();
  const parsed = invoiceNumberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: z.flattenError(parsed.error).fieldErrors.number?.[0] };
  const refused = await attempt(() => renumberInvoice(prisma, z.uuid().parse(id), parsed.data.number, user));
  if (refused) return refused;
  redirect(`/invoices/${id}`);
}
