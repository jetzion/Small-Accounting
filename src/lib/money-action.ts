import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";

/** State of a payment, refund, or void form. */
export interface MoneyFormState {
  fieldErrors?: FieldErrors;
  formError?: string;
  values?: Record<string, string>;
}

/**
 * For server actions: check the session, validate, run the change, then go to
 * `redirectTo`. Refusals (`refusals` error classes, or a closed period) come
 * back as a form message with the submitted values.
 */
export async function handleMoneyForm<S extends z.ZodType>(
  schema: S,
  formData: FormData,
  refusals: (new (...args: never[]) => Error)[],
  change: (data: z.output<S>, userId: string) => Promise<unknown>,
  redirectTo: string,
): Promise<MoneyFormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors as FieldErrors, values };
  try {
    await change(parsed.data, user.id);
  } catch (e) {
    if (e instanceof LedgerError || refusals.some((r) => e instanceof r)) return { formError: (e as Error).message, values };
    throw e;
  }
  redirect(redirectTo);
}
