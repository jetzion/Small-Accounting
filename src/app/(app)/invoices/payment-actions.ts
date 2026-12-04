"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleMoneyForm, type MoneyFormState } from "@/lib/money-action";
import { InvoiceError } from "@/modules/sales/invoices";
import {
  correctCustomerPayment,
  paymentSchema,
  recordCustomerPayment,
  recordCustomerRefund,
  refundSchema,
  voidCustomerPayment,
  voidCustomerRefund,
  voidSchema,
} from "@/modules/sales/payments";

const back = (invoiceId: string) => `/invoices/${z.uuid().parse(invoiceId)}`;

export async function recordPaymentAction(invoiceId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(paymentSchema, formData, [InvoiceError], (data, userId) => recordCustomerPayment(prisma, z.uuid().parse(invoiceId), data, userId), back(invoiceId));
}

export async function correctPaymentAction(invoiceId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(paymentSchema, formData, [InvoiceError], (data, userId) => correctCustomerPayment(prisma, z.uuid().parse(paymentId), data, userId), back(invoiceId));
}

export async function recordRefundAction(invoiceId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(refundSchema, formData, [InvoiceError], (data, userId) => recordCustomerRefund(prisma, z.uuid().parse(paymentId), data, userId), back(invoiceId));
}

export async function voidPaymentAction(invoiceId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(voidSchema, formData, [InvoiceError], (data, userId) => voidCustomerPayment(prisma, z.uuid().parse(paymentId), data, userId), back(invoiceId));
}

export async function voidRefundAction(invoiceId: string, refundId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(voidSchema, formData, [InvoiceError], (data, userId) => voidCustomerRefund(prisma, z.uuid().parse(refundId), data, userId), back(invoiceId));
}
