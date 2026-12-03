"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { submittedValues } from "@/lib/form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { createCustomer, customerSchema, setCustomerArchived, updateCustomer } from "@/modules/sales/customers";

export interface SaveCustomerState {
  fieldErrors?: FieldErrors;
  /** What was submitted, shown again after React resets the form. */
  values?: Record<string, string>;
}

/** Create (id null) or update a customer, then return to the list. */
export async function saveCustomer(id: string | null, _prev: SaveCustomerState, formData: FormData): Promise<SaveCustomerState> {
  const { user } = await requireSession();
  const parsed = customerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: submittedValues(formData) };
  if (id) await updateCustomer(prisma, z.uuid().parse(id), parsed.data, user.id);
  else await createCustomer(prisma, parsed.data, user.id);
  redirect("/customers");
}

/** Archive or restore a customer, then reload its page. */
export async function archiveCustomer(id: string, archived: boolean) {
  const { user } = await requireSession();
  await setCustomerArchived(prisma, z.uuid().parse(id), archived, user.id);
  redirect(`/customers/${id}`);
}
