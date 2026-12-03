"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { submittedValues } from "@/lib/form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { createVendor, vendorSchema, setVendorArchived, updateVendor } from "@/modules/purchases/vendors";

export interface SaveVendorState {
  fieldErrors?: FieldErrors;
  /** What was submitted, shown again after React resets the form. */
  values?: Record<string, string>;
}

/** Create (id null) or update a vendor, then return to the list. */
export async function saveVendor(id: string | null, _prev: SaveVendorState, formData: FormData): Promise<SaveVendorState> {
  const { user } = await requireSession();
  const parsed = vendorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  if (id) await updateVendor(prisma, z.uuid().parse(id), parsed.data, user.id);
  else await createVendor(prisma, parsed.data, user.id);
  redirect("/vendors");
}

/** Archive or restore a vendor, then reload its page. */
export async function archiveVendor(id: string, archived: boolean) {
  const { user } = await requireSession();
  await setVendorArchived(prisma, z.uuid().parse(id), archived, user.id);
  redirect(`/vendors/${id}`);
}
