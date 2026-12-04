import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { money, sum } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { incomeLines } from "@/modules/reporting/income-lines";
import { profitAndLoss } from "@/modules/reporting/reports";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { createDraft, invoiceSchema, sendInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment, recordCustomerRefund, refundSchema, voidCustomerPayment, voidSchema } from "@/modules/sales/payments";
import { createTestUser, resetDb, testDb } from "../test-db";

/*
 * 2026-01-10  Acme pays 1,000 by check; 100 refunded 2026-02-01
 * 2026-01-20  Beta pays 300 by ACH
 * 2026-02-05  Beta pays 50 by check, voided 2026-02-06
 * 2026-02-15  other income 40
 * Total income: 1,000 + 300 - 100 + 50 - 50 + 40 = 1,240
 */
const from = new Date("2026-01-01");
const to = new Date("2026-12-31");
const invoices: Record<string, { id: string; number: string }> = {};

beforeAll(async () => {
  await resetDb();
  const userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const bank = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
  const blank = { contactName: "", email: "", phone: "", taxId: "", termsDays: "", notes: "", billingAddress: "" };
  for (const name of ["Acme", "Beta"]) {
    const customer = await createCustomer(testDb, customerSchema.parse({ ...blank, type: "company", name }), userId);
    const draft = await createDraft(testDb, invoiceSchema.parse({ customerId: customer.id, invoiceDate: "2026-01-02", dueDate: "2026-02-01", description: "", discount: "", notes: "", items: [{ description: "Work", quantity: "1", unitPrice: "2000" }] }), userId);
    const sent = await sendInvoice(testDb, draft.id, userId);
    invoices[name] = { id: sent.id, number: sent.number! };
  }
  const pay = (name: string, amount: string, date: string, method: string) =>
    recordCustomerPayment(testDb, invoices[name].id, paymentSchema.parse({ paymentDate: date, amount, method, bankAccountId: bank.id, reference: "", notes: "" }), userId);

  const acme = await pay("Acme", "1000", "2026-01-10", "check");
  await recordCustomerRefund(testDb, acme.id, refundSchema.parse({ refundDate: "2026-02-01", amount: "100", bankAccountId: bank.id, reason: "Overcharge" }), userId);
  await pay("Beta", "300", "2026-01-20", "ach");
  const mistake = await pay("Beta", "50", "2026-02-05", "check");
  await voidCustomerPayment(testDb, mistake.id, voidSchema.parse({ date: "2026-02-06", reason: "Bounced" }), userId);
  await recordManualTransaction(testDb, { type: "other_income", txnDate: new Date("2026-02-15"), amount: money("40"), toBankAccountId: bank.id }, userId);
});

afterAll(() => testDb.$disconnect());

describe("incomeLines", () => {
  it("gives each income line its customer, invoice, and payment method; refunds and voids keep the payment's", async () => {
    const lines = await incomeLines(testDb, from, to);
    const [acme, beta] = [invoices.Acme.number, invoices.Beta.number];
    expect(lines.map((l) => [l.date.toISOString().slice(0, 10), l.amount.toFixed(2), l.account, l.customer, l.invoice, l.method])).toEqual([
      ["2026-01-10", "1000.00", "Business Revenue", "Acme", acme, "Check"],
      ["2026-01-20", "300.00", "Business Revenue", "Beta", beta, "ACH"],
      ["2026-02-01", "-100.00", "Business Revenue", "Acme", acme, "Check"],
      ["2026-02-05", "50.00", "Business Revenue", "Beta", beta, "Check"],
      ["2026-02-06", "-50.00", "Business Revenue", "Beta", beta, "Check"],
      ["2026-02-15", "40.00", "Other Income", "Other income", "Other income", "Other income"],
    ]);
    expect(lines[2].href).toBe(`/invoices/${invoices.Acme.id}`);
  });

  it("adds up to the P&L's total income", async () => {
    const lines = await incomeLines(testDb, from, to);
    const pl = await profitAndLoss(testDb, from, to);
    expect(sum(lines.map((l) => l.amount)).toFixed(2)).toBe("1240.00");
    expect(pl.totalIncome.toFixed(2)).toBe("1240.00");
  });
});
