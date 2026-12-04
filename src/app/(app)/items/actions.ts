"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { submittedValues } from "@/lib/form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { createSalesItem, SalesItemError, salesItemSchema, setSalesItemArchived, updateSalesItem } from "@/modules/sales/sales-items";

export interface SaveItemState {
  fieldErrors?: FieldErrors;
  /** What was submitted, shown again after React resets the form. */
  values?: Record<string, string>;
}

/** Create (id null) or update an item, then return to the list. */
export async function saveItem(id: string | null, _prev: SaveItemState, formData: FormData): Promise<SaveItemState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = salesItemSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    if (id) await updateSalesItem(prisma, z.uuid().parse(id), parsed.data, user.id);
    else await createSalesItem(prisma, parsed.data, user.id);
  } catch (e) {
    if (e instanceof SalesItemError) return { fieldErrors: { name: [e.message] }, values };
    throw e;
  }
  redirect("/items");
}

/** Archive or restore an item, then reload its page. */
export async function archiveItem(id: string, archived: boolean) {
  const { user } = await requireSession();
  await setSalesItemArchived(prisma, z.uuid().parse(id), archived, user.id);
  redirect(`/items/${id}`);
}
