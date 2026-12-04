"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { deleteBankAccount } from "@/modules/banking/account-delete";
import {
  BankAccountError,
  bankAccountDetailsSchema,
  bankAccountSchema,
  correctOpeningBalance,
  createBankAccount,
  openingBalanceSchema,
  setBankAccountActive,
  updateBankAccount,
} from "@/modules/banking/accounts";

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

/** Save an account's name, institution, and description, then show it. */
export async function updateBankAccountAction(id: string, _prev: SaveBankAccountState, formData: FormData): Promise<SaveBankAccountState> {
  const { user } = await requireSession();
  const accountId = z.uuid().parse(id);
  const values = submittedValues(formData);
  const parsed = bankAccountDetailsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  await updateBankAccount(prisma, accountId, parsed.data, user.id);
  redirect(`/bank-accounts/${accountId}`);
}

export interface BankAccountActionState {
  error?: string;
}

/** Deactivate or reactivate an account. Refused for the default deposit account. */
export async function setBankAccountActiveAction(id: string, isActive: boolean): Promise<BankAccountActionState> {
  const { user } = await requireSession();
  const accountId = z.uuid().parse(id);
  try {
    await setBankAccountActive(prisma, accountId, isActive, user.id);
  } catch (e) {
    if (e instanceof BankAccountError) return { error: e.message };
    throw e;
  }
  redirect(`/bank-accounts/${accountId}`);
}

/** Correct the account's opening balance, then show the account. */
export async function correctOpeningBalanceAction(id: string, _prev: SaveBankAccountState, formData: FormData): Promise<SaveBankAccountState> {
  const { user } = await requireSession();
  const accountId = z.uuid().parse(id);
  const values = submittedValues(formData);
  const parsed = openingBalanceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    await correctOpeningBalance(prisma, accountId, parsed.data.openingBalance, user.id);
  } catch (e) {
    if (e instanceof BankAccountError || e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect(`/bank-accounts/${accountId}`);
}

/** Delete an account created by mistake, then return to the list. The rules are in deleteBankAccount. */
export async function deleteBankAccountAction(id: string): Promise<BankAccountActionState> {
  const { user } = await requireSession();
  const accountId = z.uuid().parse(id);
  try {
    await deleteBankAccount(prisma, accountId, user);
  } catch (e) {
    if (e instanceof BankAccountError) return { error: e.message };
    throw e;
  }
  redirect("/bank-accounts");
}
