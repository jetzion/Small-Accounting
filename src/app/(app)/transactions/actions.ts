"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues, voidFormSchema } from "@/lib/form";
import { handleMoneyForm, type MoneyFormState } from "@/lib/money-action";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { manualTransactionSchema, recordManualTransaction, voidManualTransaction } from "@/modules/banking/transactions";

/** Record and post a manual transaction, then show it. */
export async function saveManualTransaction(_prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = manualTransactionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors as FieldErrors, values };
  let id: string;
  try {
    id = (await recordManualTransaction(prisma, parsed.data, user.id)).id;
  } catch (e) {
    if (e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect(`/transactions/${id}`);
}

/** Void a manual transaction by reversing its entry on the given date. */
export async function voidManualTransactionAction(id: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  const txnId = z.uuid().parse(id);
  return handleMoneyForm(voidFormSchema, formData, [], (data, userId) => voidManualTransaction(prisma, txnId, data.date, data.reason, userId), `/transactions/${txnId}`);
}
