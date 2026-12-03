"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { bankAccountSchema, createBankAccount } from "@/modules/banking/accounts";

export interface SaveBankAccountState {
  fieldErrors?: FieldErrors;
  formError?: string;
  values?: Record<string, string>;
}

/** Create a money account with its opening balance entry, then return to the list. */
export async function saveBankAccount(_prev: SaveBankAccountState, formData: FormData): Promise<SaveBankAccountState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = bankAccountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    await createBankAccount(prisma, parsed.data, user.id);
  } catch (e) {
    if (e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect("/bank-accounts");
}
