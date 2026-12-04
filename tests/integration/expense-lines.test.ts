import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { money, sum } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { billPaymentSchema, billVoidSchema, recordBillPayment, vendorRefundSchema } from "@/modules/purchases/bill-payments";
import { billSchema, createDraftBill, openBill } from "@/modules/purchases/bills";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { recordExpenseRefund } from "@/modules/purchases/expense-refunds";
import { createExpense, expenseSchema, voidExpense } from "@/modules/purchases/expenses";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { expenseLines } from "@/modules/reporting/expense-lines";
import { profitAndLoss } from "@/modules/reporting/reports";
import { createTestUser, resetDb, testDb } from "../test-db";

const from = new Date("2026-01-01");
const to = new Date("2026-12-31");
let expenseId: string;

beforeAll(async () => {
  await resetDb();
  const userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const opening = { openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") };
  const checking = (await createBankAccount(testDb, { name: "Checking", kind: "checking", ...opening }, userId)).id;
  const visa = (await createBankAccount(testDb, { name: "Visa", kind: "credit_card", ...opening }, userId)).id;
  const loan = (await createBankAccount(testDb, { name: "Truck loan", kind: "loan", ...opening }, userId)).id;
  const opex = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  const category = async (name: string) => (await createCategory(testDb, categorySchema.parse({ name, parentId: "", description: "", ledgerAccountId: opex }), userId)).id;
  const [fuel, tools] = [await category("Fuel"), await category("Tools")];
  const vendor = async (name: string) => (await createVendor(testDb, vendorSchema.parse({ name, contactName: "", email: "", phone: "", taxId: "", termsDays: "", address: "", notes: "" }), userId)).id;
  const [shell, depot] = [await vendor("Shell"), await vendor("Home Depot")];
  const spend = (vendorId: string, categoryId: string, amount: string, date: string) =>
    createExpense(testDb, expenseSchema.parse({ expenseDate: date, vendorId, description: "Buy", categoryId, amount, method: "card", bankAccountId: checking, reference: "", notes: "" }), true, userId);

  expenseId = (await spend(shell, fuel, "60", "2026-02-01")).id;
  await recordExpenseRefund(testDb, expenseId, vendorRefundSchema.parse({ refundDate: "2026-02-03", amount: "10", bankAccountId: checking, reason: "Overcharged" }), userId);
  const voided = await spend("", tools, "99", "2026-02-04");
  await voidExpense(testDb, voided.id, billVoidSchema.parse({ date: "2026-02-05", reason: "Duplicate" }), userId);

  const bill = await createDraftBill(
    testDb,
    billSchema.parse({
      vendorId: depot,
      billNumber: "HD-1",
      billDate: "2026-03-01",
      dueDate: "2026-03-31",
      description: "",
      notes: "",
      items: [
        { description: "Drill", categoryId: tools, amount: "200" },
        { description: "Gas can", categoryId: fuel, amount: "100" },
      ],
    }),
    userId,
  );
  await openBill(testDb, bill.id, userId);
  await recordBillPayment(testDb, bill.id, billPaymentSchema.parse({ paymentDate: "2026-03-10", amount: "300", method: "card", bankAccountId: visa, reference: "", notes: "" }), userId);
  await recordManualTransaction(testDb, { type: "loan_payment", txnDate: new Date("2026-04-01"), amount: money("100"), interestAmount: money("30"), fromBankAccountId: checking, toBankAccountId: loan }, userId);
  await createExpense(testDb, expenseSchema.parse({ expenseDate: "2026-04-02", vendorId: shell, description: "Fuel on personal card", categoryId: fuel, amount: "40", method: "card", bankAccountId: "owner", reference: "", notes: "" }), true, userId);
});

afterAll(() => testDb.$disconnect());

describe("expenseLines", () => {
  it("gives each expense line its vendor, category, and the account the money left", async () => {
    const lines = await expenseLines(testDb, from, to);
    expect(lines.map((l) => [l.date.toISOString().slice(0, 10), l.amount.toFixed(2), l.category, l.vendor, l.paidFrom])).toEqual([
      ["2026-02-01", "60.00", "Fuel", "Shell", "Checking"],
      ["2026-02-03", "-10.00", "Fuel", "Shell", "Checking"],
      ["2026-02-04", "99.00", "Tools", "No vendor", "Checking"],
      ["2026-02-05", "-99.00", "Tools", "No vendor", "Checking"],
      ["2026-03-10", "200.00", "Tools", "Home Depot", "Visa"],
      ["2026-03-10", "100.00", "Fuel", "Home Depot", "Visa"],
      ["2026-04-01", "30.00", "Uncategorized", "No vendor", "Checking"],
      ["2026-04-02", "40.00", "Fuel", "Shell", "Paid by owner"],
    ]);
    expect(lines[1].href).toBe(`/expenses/${expenseId}`);
  });

  it("adds up to the P&L's total expenses", async () => {
    const lines = await expenseLines(testDb, from, to);
    expect(sum(lines.map((l) => l.amount)).toFixed(2)).toBe((await profitAndLoss(testDb, from, to)).totalExpenses.toFixed(2));
  });
});
