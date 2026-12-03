import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { money, sum } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { expensesByCategory, incomeByCustomer, monthlyTotals, recentEntries } from "@/modules/reporting/dashboard";
import { profitAndLoss } from "@/modules/reporting/reports";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { createDraft, invoiceSchema, sendInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment, recordCustomerRefund, refundSchema, voidCustomerPayment, voidSchema } from "@/modules/sales/payments";
import { createTestUser, resetDb, testDb } from "../test-db";

/*
 * 2026-01-10  Acme pays 1,000; refunded 100 on 2026-02-01
 * 2026-01-20  Beta pays 300
 * 2026-02-05  Beta pays 50, voided 2026-02-06
 * 2026-02-15  other income 40
 * 2026-02-20  Paper 120 (Supplies); 2026-03-01 Power 80 (Utilities)
 * 2026-03-05  loan payment interest 25 (no category)
 */
let userId: string;
let expenseId: string;
const d = (iso: string) => new Date(iso);
const from = d("2026-01-01");
const to = d("2026-03-31");

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const bank = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("1000"), openingBalanceDate: d("2025-12-31") }, userId);
  const loan = await createBankAccount(testDb, { name: "Loan", kind: "loan", openingBalance: money("500"), openingBalanceDate: d("2025-12-31") }, userId);
  const blank = { contactName: "", email: "", phone: "", taxId: "", termsDays: "", notes: "", billingAddress: "" };
  const invoiceFor = async (name: string) => {
    const customer = await createCustomer(testDb, customerSchema.parse({ ...blank, type: "company", name }), userId);
    const draft = await createDraft(testDb, invoiceSchema.parse({ customerId: customer.id, invoiceDate: "2026-01-02", dueDate: "2026-02-01", description: "", discount: "", notes: "", items: [{ description: "Work", quantity: "1", unitPrice: "2000" }] }), userId);
    return (await sendInvoice(testDb, draft.id, userId)).id;
  };
  const pay = (invoiceId: string, amount: string, date: string) =>
    recordCustomerPayment(testDb, invoiceId, paymentSchema.parse({ paymentDate: date, amount, method: "check", bankAccountId: bank.id, reference: "", notes: "" }), userId);

  const acmePayment = await pay(await invoiceFor("Acme"), "1000", "2026-01-10");
  await recordCustomerRefund(testDb, acmePayment.id, refundSchema.parse({ refundDate: "2026-02-01", amount: "100", bankAccountId: bank.id, reason: "Overcharge" }), userId);
  const beta = await invoiceFor("Beta");
  await pay(beta, "300", "2026-01-20");
  const mistake = await pay(beta, "50", "2026-02-05");
  await voidCustomerPayment(testDb, mistake.id, voidSchema.parse({ date: "2026-02-06", reason: "Bounced" }), userId);
  await recordManualTransaction(testDb, { type: "other_income", txnDate: d("2026-02-15"), amount: money("40"), toBankAccountId: bank.id }, userId);

  const opex = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  const cat = (name: string) => createCategory(testDb, categorySchema.parse({ name, parentId: "", description: "", ledgerAccountId: opex }), userId);
  const supplies = await cat("Supplies");
  const utilities = await cat("Utilities");
  const spend = (categoryId: string, amount: string, date: string, description: string) =>
    createExpense(testDb, expenseSchema.parse({ expenseDate: date, vendorId: "", description, categoryId, amount, method: "card", bankAccountId: bank.id, reference: "", notes: "" }), true, userId);
  expenseId = (await spend(supplies.id, "120", "2026-02-20", "Paper")).id;
  await spend(utilities.id, "80", "2026-03-01", "Power");
  await recordManualTransaction(testDb, { type: "loan_payment", txnDate: d("2026-03-05"), amount: money("25"), interestAmount: money("25"), fromBankAccountId: bank.id, toBankAccountId: loan.id }, userId);
});

afterAll(() => testDb.$disconnect());

const show = (rows: { name: string; amount: { toFixed(n: number): string } }[]) => rows.map((r) => `${r.name} ${r.amount.toFixed(2)}`);

describe("dashboard figures", () => {
  it("income by customer is net of refunds and voids and adds up to total income", async () => {
    const rows = await incomeByCustomer(testDb, from, to);
    expect(show(rows)).toEqual(["Acme 900.00", "Beta 300.00", "Other income 40.00"]);
    expect(sum(rows.map((r) => r.amount)).toFixed(2)).toBe((await profitAndLoss(testDb, from, to)).totalIncome.toFixed(2));
  });

  it("monthly totals match the P&L month by month, clipped to the range", async () => {
    const months = await monthlyTotals(testDb, d("2026-01-15"), to);
    expect(months.map((m) => [m.month.toISOString().slice(0, 7), m.income.toFixed(2), m.expenses.toFixed(2), m.net.toFixed(2)])).toEqual([
      ["2026-01", "300.00", "0.00", "300.00"],
      ["2026-02", "-60.00", "120.00", "-180.00"],
      ["2026-03", "0.00", "105.00", "-105.00"],
    ]);
  });

  it("lists expense categories largest first, naming lines with no category after their account", async () => {
    expect(show(expensesByCategory(await profitAndLoss(testDb, from, to)))).toEqual(["Supplies 120.00", "Utilities 80.00", "Interest Expense (no category) 25.00"]);
  });

  it("lists the latest entries newest first with links", async () => {
    const recent = await recentEntries(testDb, 3);
    expect(recent.map((e) => [e.date.toISOString().slice(0, 10), e.amount.toFixed(2)])).toEqual([
      ["2026-03-05", "25.00"],
      ["2026-03-01", "80.00"],
      ["2026-02-20", "120.00"],
    ]);
    expect(recent[2].href).toBe(`/expenses/${expenseId}`);
  });
});
