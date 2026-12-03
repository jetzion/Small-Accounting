"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { blobStore } from "@/lib/file-store";
import { requireSession } from "@/lib/session";
import { extractReceipt } from "@/modules/receipts/extraction";
import { attachReceipt, ReceiptError, uploadReceipt } from "@/modules/receipts/receipts";

export interface ReceiptActionState {
  error?: string;
}

/**
 * Upload the form's `file`. From an expense page (expenseId set) the receipt is
 * attached and the expense shown again; otherwise the new receipt opens.
 */
export async function uploadReceiptAction(expenseId: string | null, _prev: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  const attachTo = expenseId ? z.uuid().parse(expenseId) : undefined;
  let receiptId: string;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    receiptId = (await uploadReceipt(prisma, blobStore, { name: file.name, bytes, expenseId: attachTo }, user.id)).receipt.id;
  } catch (e) {
    if (e instanceof ReceiptError) return { error: e.message };
    throw e;
  }
  redirect(attachTo ? `/expenses/${attachTo}` : `/receipts/${receiptId}`);
}

/** Attach to the chosen expense; an empty choice detaches. */
export async function attachReceiptAction(id: string, _prev: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { user } = await requireSession();
  const receiptId = z.uuid().parse(id);
  const choice = z.union([z.literal(""), z.uuid()]).parse(formData.get("expenseId") ?? "");
  try {
    await attachReceipt(prisma, receiptId, choice || null, user.id);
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
