"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleMoneyForm, type MoneyFormState } from "@/lib/money-action";
import {
  billPaymentSchema,
  billVoidSchema,
  recordBillPayment,
  recordVendorRefund,
  vendorRefundSchema,
  voidBillPayment,
  voidVendorRefund,
} from "@/modules/purchases/bill-payments";
import { BillError } from "@/modules/purchases/bills";

const back = (billId: string) => `/bills/${z.uuid().parse(billId)}`;

export async function recordBillPaymentAction(billId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(billPaymentSchema, formData, [BillError], (data, userId) => recordBillPayment(prisma, z.uuid().parse(billId), data, userId), back(billId));
}

export async function recordVendorRefundAction(billId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(vendorRefundSchema, formData, [BillError], (data, userId) => recordVendorRefund(prisma, z.uuid().parse(paymentId), data, userId), back(billId));
}

export async function voidBillPaymentAction(billId: string, paymentId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(billVoidSchema, formData, [BillError], (data, userId) => voidBillPayment(prisma, z.uuid().parse(paymentId), data, userId), back(billId));
}

export async function voidVendorRefundAction(billId: string, refundId: string, _prev: MoneyFormState, formData: FormData) {
  return handleMoneyForm(billVoidSchema, formData, [BillError], (data, userId) => voidVendorRefund(prisma, z.uuid().parse(refundId), data, userId), back(billId));
}
