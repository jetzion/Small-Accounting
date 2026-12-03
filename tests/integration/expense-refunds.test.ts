import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount, Expense } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { billVoidSchema, vendorRefundSchema } from "@/modules/purchases/bill-payments";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { recordExpenseRefund, voidExpenseRefund } from "@/modules/purchases/expense-refunds";
import { createExpense, expenseSchema, expenseVoidSchema, voidExpense } from "@/modules/purchases/expenses";
import { balanceSheet, profitAndLoss } from "@/modules/reporting/reports";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let expense: Expense;

const d = (iso: string) => new Date(iso);
const refund = (amount: string, date = "2026-03-15", bankAccountId = visa.id) =>
  vendorRefundSchema.parse({ refundDate: date, amount, bankAccountId, reason: "Returned toner" });
const voiding = (date = "2026-03-25") => billVoidSchema.parse({ date, reason: "Card dispute reversed" });
const expensesTotal = async (from: string, to: string) => (await profitAndLoss(testDb, d(from), d(to))).totalExpenses.toFixed(2);

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const open = (name: string, kind: BankAccount["kind"]) =>
    createBankAccount(testDb, { name, kind, openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId);
  checking = await open("Checking", "checking");
  visa = await open("Visa", "credit_card");
  const opex = await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } });
  const supplies = await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId: opex.id }), userId);
  expense = await createExpense(
    testDb,
    expenseSchema.parse({
      expenseDate: "2026-03-05", vendorId: "", description: "Toner", categoryId: supplies.id, amount: "200",
      method: "card", bankAccountId: visa.id, reference: "", notes: "",
    }),
    true,
    userId,
  );
});

afterAll(() => testDb.$disconnect());

describe("refunds on expenses", () => {
  it("reduce the expense on the refund date and return the money to the chosen account", async () => {
    await recordExpenseRefund(testDb, expense.id, refund("50", "2026-04-02"), userId);
    expect(await expensesTotal("2026-03-01", "2026-03-31")).toBe("200.00");
    expect(await expensesTotal("2026-04-01", "2026-04-30")).toBe("-50.00");
    const bs = await balanceSheet(testDb, d("2026-04-30"));
    expect(bs.liabilities.map((l) => `${l.name} ${l.amount.toFixed(2)}`)).toEqual(["Visa 150.00"]);
  });

  it("are limited to what is left, dated on or after the expense, and need a posted expense", async () => {
    await recordExpenseRefund(testDb, expense.id, refund("150"), userId);
    await expect(recordExpenseRefund(testDb, expense.id, refund("50.01"), userId)).rejects.toThrow("The refund is more than the 50.00 left on this expense.");
    await expect(recordExpenseRefund(testDb, expense.id, refund("10", "2026-03-04"), userId)).rejects.toThrow("The refund date is before the expense date.");
    const draft = await createExpense(testDb, expenseSchema.parse({
      expenseDate: "2026-03-05", vendorId: "", description: "Draft", categoryId: expense.categoryId, amount: "20",
      method: "cash", bankAccountId: checking.id, reference: "", notes: "",
    }), false, userId);
    await expect(recordExpenseRefund(testDb, draft.id, refund("5"), userId)).rejects.toThrow("Refunds can only be recorded on posted expenses.");
  });

  it("never refund more than the expense when recorded at the same time", async () => {
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => recordExpenseRefund(testDb, expense.id, refund("60"), userId)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await expensesTotal("2026-03-01", "2026-03-31")).toBe("20.00");
  });

  it("void by reversal; the expense can be voided only after its refunds", async () => {
    const r = await recordExpenseRefund(testDb, expense.id, refund("50"), userId);
    const voidingExpense = expenseVoidSchema.parse({ date: "2026-03-28", reason: "Duplicate" });
    await expect(voidExpense(testDb, expense.id, voidingExpense, userId)).rejects.toThrow("Void this expense's refunds first.");
    await voidExpenseRefund(testDb, r.id, voiding(), userId);
    await expect(voidExpenseRefund(testDb, r.id, voiding(), userId)).rejects.toThrow("This refund is already void.");
    expect(await expensesTotal("2026-03-01", "2026-03-31")).toBe("200.00");
    await voidExpense(testDb, expense.id, voidingExpense, userId);
    expect(await expensesTotal("2026-03-01", "2026-03-31")).toBe("0.00");
  });

  it("a refund belongs to exactly one bill payment or expense (database check)", async () => {
    const base = { refundDate: d("2026-03-15"), amount: 10, bankAccountId: visa.id, reason: "x" };
    await expect(testDb.vendorRefund.create({ data: base })).rejects.toThrow(/vendor_refunds_source_check/);
  });
});
