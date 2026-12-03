"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { itemFormErrors, parseItems, type ItemFormErrors } from "@/lib/item-form";
import { requireSession } from "@/lib/session";
import { voidBill } from "@/modules/purchases/bill-payments";
import { BillError, billSchema, createDraftBill, deleteDraftBill, openBill, updateDraftBill } from "@/modules/purchases/bills";

export interface BillFormState extends ItemFormErrors {
  formError?: string;
}

/** Save a draft bill (id null creates one). Items arrive as JSON in the `items` field. */
export async function saveBill(id: string | null, _prev: BillFormState, formData: FormData): Promise<BillFormState> {
  const { user } = await requireSession();
  const parsed = billSchema.safeParse({ ...Object.fromEntries(formData), items: parseItems(formData.get("items")) });
  if (!parsed.success) return itemFormErrors(parsed.error);
  let billId: string;
  try {
    billId = id ? (await updateDraftBill(prisma, z.uuid().parse(id), parsed.data, user.id)).id : (await createDraftBill(prisma, parsed.data, user.id)).id;
  } catch (e) {
    if (e instanceof BillError) return { formError: e.message };
    throw e;
  }
  redirect(`/bills/${billId}`);
}

export interface BillActionState {
  error?: string;
}

async function attempt(change: () => Promise<unknown>): Promise<BillActionState | undefined> {
  try {
    await change();
  } catch (e) {
    if (e instanceof BillError) return { error: e.message };
    throw e;
  }
}

export async function openBillAction(id: string): Promise<BillActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => openBill(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect(`/bills/${id}`);
}

export async function deleteBillAction(id: string): Promise<BillActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => deleteDraftBill(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect("/bills");
}

export async function voidBillAction(id: string, _prev: BillActionState, formData: FormData): Promise<BillActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => voidBill(prisma, z.uuid().parse(id), String(formData.get("reason") ?? ""), user.id));
  if (refused) return refused;
  redirect(`/bills/${id}`);
}
