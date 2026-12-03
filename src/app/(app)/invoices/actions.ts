"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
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

export interface InvoiceFormState {
  fieldErrors?: FieldErrors;
  /** First error per item row, by row index. */
  itemErrors?: Record<number, string>;
  formError?: string;
}

/** Split Zod issues into field errors and per-row item errors. */
function formErrors(error: z.ZodError): InvoiceFormState {
  const itemErrors: Record<number, string> = {};
  for (const issue of error.issues) {
    const [field, row] = issue.path;
    if (field === "items" && typeof row === "number") itemErrors[row] ??= issue.message;
  }
  // Row errors show on their row; only invoice-level issues go to fieldErrors (e.g. "Add at least one item.").
  const topLevel = new z.ZodError(error.issues.filter((i) => i.path.length <= 1));
  return { fieldErrors: z.flattenError(topLevel).fieldErrors, itemErrors };
}

/** Items JSON from the form; anything unreadable counts as no items. */
function parseItems(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    return [];
  }
}

/** Save a draft (id null creates one). Items arrive as JSON in the `items` field. */
export async function saveInvoice(id: string | null, _prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const { user } = await requireSession();
  const parsed = invoiceSchema.safeParse({ ...Object.fromEntries(formData), items: parseItems(formData.get("items")) });
  if (!parsed.success) return formErrors(parsed.error);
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
