"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { handleMoneyForm, type MoneyFormState } from "@/lib/money-action";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { billVoidSchema, vendorRefundSchema } from "@/modules/purchases/bill-payments";
import { recordExpenseRefund, voidExpenseRefund } from "@/modules/purchases/expense-refunds";
import {
  correctPostedExpense,
  createExpense,
  deleteDraftExpense,
  deletePostedExpense,
  duplicateExpense,
  ExpenseError,
  expenseSchema,
  expenseVoidSchema,
  postExpense,
  updateDraftExpense,
  voidExpense,
} from "@/modules/purchases/expenses";
import { duplicateWarning } from "./duplicates";

export interface ExpenseFormState {
  fieldErrors?: FieldErrors;
  formError?: string;
  values?: Record<string, string>;
  /** Possible duplicates found on save, and the key the user confirms to save anyway. */
  duplicates?: { lines: string[]; confirmKey: string };
}

/**
 * Save an expense (id null creates one) as a draft, or post it when the
 * `intent` button is "post"; "correct" changes a posted expense in place. Possible duplicates are shown first unless the
 * user already confirmed this vendor, date, and amount.
 */
export async function saveExpense(id: string | null, _prev: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const input = parsed.data;
  const expenseId = id && z.uuid().parse(id);

  const duplicates = await duplicateWarning(input, formData, expenseId);
  if (duplicates) return { values, duplicates };

  const intent = formData.get("intent");
  const andPost = intent === "post";
  let savedId: string;
  try {
    if (!expenseId) savedId = (await createExpense(prisma, input, andPost, user.id)).id;
    else if (intent === "correct") savedId = (await correctPostedExpense(prisma, expenseId, input, user.id)).id;
    else savedId = (await updateDraftExpense(prisma, expenseId, input, andPost, user.id)).id;
  } catch (e) {
    if (e instanceof ExpenseError || e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect(`/expenses/${savedId}`);
}

export interface ExpenseActionState {
  error?: string;
}

async function attempt(change: () => Promise<unknown>): Promise<ExpenseActionState | undefined> {
  try {
    await change();
  } catch (e) {
    if (e instanceof ExpenseError || e instanceof LedgerError) return { error: e.message };
    throw e;
  }
}

export async function postExpenseAction(id: string): Promise<ExpenseActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => postExpense(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect(`/expenses/${id}`);
}

export async function deleteExpenseAction(id: string): Promise<ExpenseActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => deleteDraftExpense(prisma, z.uuid().parse(id), user.id));
  if (refused) return refused;
  redirect("/expenses");
}

/** Copy into a new draft dated today and open it for editing. */
export async function duplicateExpenseAction(id: string): Promise<ExpenseActionState> {
  const { user } = await requireSession();
  const copy = await duplicateExpense(prisma, z.uuid().parse(id), today(), user.id);
  redirect(`/expenses/${copy.id}/edit`);
}

export async function voidExpenseAction(id: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  const expenseId = z.uuid().parse(id);
  return handleMoneyForm(expenseVoidSchema, formData, [ExpenseError], (data, userId) => voidExpense(prisma, expenseId, data, userId), `/expenses/${expenseId}`);
}

export async function recordExpenseRefundAction(expenseId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  const id = z.uuid().parse(expenseId);
  return handleMoneyForm(vendorRefundSchema, formData, [ExpenseError], (data, userId) => recordExpenseRefund(prisma, id, data, userId), `/expenses/${id}`);
}

export async function voidExpenseRefundAction(expenseId: string, refundId: string, _prev: MoneyFormState, formData: FormData): Promise<MoneyFormState> {
  const [id, refund] = [z.uuid().parse(expenseId), z.uuid().parse(refundId)];
  return handleMoneyForm(billVoidSchema, formData, [ExpenseError], (data, userId) => voidExpenseRefund(prisma, refund, data, userId), `/expenses/${id}`);
}

/** Delete a posted or voided expense entered by mistake (administrators only). */
export async function deletePostedExpenseAction(id: string): Promise<ExpenseActionState> {
  const { user } = await requireSession();
  const refused = await attempt(() => deletePostedExpense(prisma, z.uuid().parse(id), user));
  if (refused) return refused;
  redirect("/expenses");
}
