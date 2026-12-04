"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { duplicateWarning } from "@/app/(app)/expenses/duplicates";
import type { ExpenseFormState } from "@/app/(app)/expenses/actions";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { blobStore } from "@/lib/file-store";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { ExpenseError, expenseSchema } from "@/modules/purchases/expenses";
import { extractReceipt } from "@/modules/receipts/extraction";
import { attachReceipt, deleteReceipt, parseTarget, ReceiptError, targetPath, uploadReceipt } from "@/modules/receipts/receipts";
import { approveReceipt, rejectReceipt } from "@/modules/receipts/review";

export interface ReceiptActionState {
  error?: string;
}

/**
 * Upload the form's `file`. From an expense or transaction page (`target` set, as
 * "expense:<id>" or "transaction:<id>") the receipt is attached and that page shown
 * again; otherwise the new receipt opens.
 */
export async function uploadReceiptAction(target: string | null, _prev: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  const attachTo = parseTarget(target ?? "") ?? undefined;
  let receiptId: string;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    receiptId = (await uploadReceipt(prisma, blobStore, { name: file.name, bytes, attachTo }, user.id)).receipt.id;
  } catch (e) {
    if (e instanceof ReceiptError) return { error: e.message };
    throw e;
  }
  redirect(attachTo ? targetPath(attachTo) : `/receipts/${receiptId}`);
}

/** Attach to the chosen expense or transaction; an empty choice detaches. */
export async function attachReceiptAction(id: string, _prev: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const receiptId = z.uuid().parse(id);
  try {
    await attachReceipt(prisma, receiptId, parseTarget(String(formData.get("attachTo") ?? "")), user.id);
  } catch (e) {
    if (e instanceof ReceiptError) return { error: e.message };
    throw e;
  }
  redirect(`/receipts/${receiptId}`);
}

/** Read the receipt with AI; the outcome, success or failure, is recorded and shown on the page. */
export async function extractReceiptAction(id: string): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const receiptId = z.uuid().parse(id);
  await extractReceipt(prisma, blobStore, receiptId, user.id, today());
  redirect(`/receipts/${receiptId}`);
}

/**
 * Create the reviewed expense from the receipt (posted when `intent` is "post") and attach it.
 * Possible duplicates are shown first, as on the expense form.
 */
export async function approveReceiptAction(id: string, _prev: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const { user } = await requireSession();
  const receiptId = z.uuid().parse(id);
  const values = submittedValues(formData);
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const duplicates = await duplicateWarning(parsed.data, formData, null);
  if (duplicates) return { values, duplicates };

  let expenseId: string;
  try {
    const checked = formData.get("checked") === "yes";
    expenseId = (await approveReceipt(prisma, receiptId, parsed.data, formData.get("intent") === "post", checked, user.id)).id;
  } catch (e) {
    if (e instanceof ReceiptError || e instanceof ExpenseError || e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect(`/expenses/${expenseId}`);
}

/** Reject the receipt, with an optional reason. */
export async function rejectReceiptAction(id: string, _prev: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const receiptId = z.uuid().parse(id);
  const reason = z.string().trim().max(500).parse(formData.get("reason") ?? "");
  try {
    await rejectReceipt(prisma, receiptId, reason || null, user.id);
  } catch (e) {
    if (e instanceof ReceiptError) return { error: e.message };
    throw e;
  }
  redirect(`/receipts/${receiptId}`);
}

/** Delete a receipt uploaded by mistake, then return to the list. */
export async function deleteReceiptAction(id: string): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  try {
    await deleteReceipt(prisma, blobStore, z.uuid().parse(id), user.id);
  } catch (e) {
    if (e instanceof ReceiptError) return { error: e.message };
    throw e;
  }
  redirect("/receipts");
}
