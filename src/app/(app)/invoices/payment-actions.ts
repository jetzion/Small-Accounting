"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { LedgerError } from "@/modules/accounting/engine";
import { InvoiceError } from "@/modules/sales/invoices";
import {
  paymentSchema,
  recordCustomerPayment,
  recordCustomerRefund,
  refundSchema,
  voidCustomerPayment,
  voidCustomerRefund,
  voidSchema,
} from "@/modules/sales/payments";

export interface MoneyFormState {
  fieldErrors?: FieldErrors;
  formError?: string;
  values?: Record<string, string>;
}

/**
 * Check the session, validate, run the change, and reload the invoice.
 * Business-rule and closed-period refusals come back as a form message.
 */
async function handle<S extends z.ZodType>(
  invoiceId: string,
  schema: S,
  formData: FormData,
  change: (data: z.output<S>, userId: string) => Promise<unknown>,
): Promise<MoneyFormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors as FieldErrors, values };
  try {
    await change(parsed.data, user.id);
  } catch (e) {
    if (e instanceof InvoiceError || e instanceof LedgerError) return { formError: e.message, values };
    throw e;
  }
  redirect(`/invoices/${z.uuid().parse(invoiceId)}`);
}

export async function recordPaymentAction(invoiceId: string, _prev: MoneyFormState, formData: FormData) {
  return handle(invoiceId, paymentSchema, formData, (data, userId) => recordCustomerPayment(prisma, z.uuid().parse(invoiceId), data, userId));
}

export async function recordRefundAction(invoiceId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handle(invoiceId, refundSchema, formData, (data, userId) => recordCustomerRefund(prisma, z.uuid().parse(paymentId), data, userId));
}

export async function voidPaymentAction(invoiceId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handle(invoiceId, voidSchema, formData, (data, userId) => voidCustomerPayment(prisma, z.uuid().parse(paymentId), data, userId));
}

export async function voidRefundAction(invoiceId: string, refundId: string, _prev: MoneyFormState, formData: FormData) {
  return handle(invoiceId, voidSchema, formData, (data, userId) => voidCustomerRefund(prisma, z.uuid().parse(refundId), data, userId));
}
