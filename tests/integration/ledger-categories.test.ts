import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { billPaymentSchema, billVoidSchema, recordBillPayment, vendorRefundSchema } from "@/modules/purchases/bill-payments";
import { billSchema, createDraftBill, openBill } from "@/modules/purchases/bills";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { recordExpenseRefund } from "@/modules/purchases/expense-refunds";
import { createExpense, expenseSchema, voidExpense } from "@/modules/purchases/expenses";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let bankId: string;
let opex: string;
const ids: Record<string, string> = {};

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  bankId = (await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("5000"), openingBalanceDate: new Date("2026-01-01") }, userId)).id;
  opex = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  for (const name of ["Supplies", "Utilities"]) {
    ids[name] = (await createCategory(testDb, categorySchema.parse({ name, parentId: "", description: "", ledgerAccountId: opex }), userId)).id;
  }
});

afterAll(() => testDb.$disconnect());

/** [category name, debit, credit] of the expense-account lines of one source record's entries. */
async function categoryLines(sourceType: "expense" | "vendor_payment" | "vendor_refund") {
  const lines = await testDb.journalEntryLine.findMany({
    where: { ledgerAccountId: opex, journalEntry: { sourceType } },
    include: { category: true },
    orderBy: [{ journalEntry: { createdAt: "asc" } }, { debit: "desc" }],
  });
  return lines.map((l) => [l.category?.name ?? null, l.debit.toFixed(2), l.credit.toFixed(2)]);
}

describe("expense categories on ledger lines", () => {
  it("an expense, its refund, and its void carry the category", async () => {
    const expense = await createExpense(
      testDb,
      expenseSchema.parse({ expenseDate: "2026-02-01", vendorId: "", description: "Paper", categoryId: ids.Supplies, amount: "120", method: "card", bankAccountId: bankId, reference: "", notes: "" }),
      true,
      userId,
    );
    await recordExpenseRefund(testDb, expense.id, vendorRefundSchema.parse({ refundDate: "2026-02-05", amount: "20", bankAccountId: bankId, reason: "Returned" }), userId);
    expect(await categoryLines("vendor_refund")).toEqual([["Supplies", "0.00", "20.00"]]);

    const other = await createExpense(
      testDb,
      expenseSchema.parse({ expenseDate: "2026-02-02", vendorId: "", description: "Power", categoryId: ids.Utilities, amount: "80", method: "ach", bankAccountId: bankId, reference: "", notes: "" }),
      true,
      userId,
    );
    await voidExpense(testDb, other.id, billVoidSchema.parse({ date: "2026-02-03", reason: "Wrong" }), userId);
    expect(await categoryLines("expense")).toEqual([
      ["Supplies", "120.00", "0.00"],
      ["Utilities", "80.00", "0.00"],
      ["Utilities", "0.00", "80.00"],
    ]);
  });

  it("a bill payment splits by category even when the categories share an account", async () => {
    const vendor = await createVendor(testDb, vendorSchema.parse({ name: "Acme", contactName: "", email: "", phone: "", taxId: "", termsDays: "", address: "", notes: "" }), userId);
    const draft = await createDraftBill(
      testDb,
      billSchema.parse({
        vendorId: vendor.id,
        billNumber: "B-1",
        billDate: "2026-02-01",
        dueDate: "2026-03-01",
        description: "",
        notes: "",
        items: [
          { description: "Paper", categoryId: ids.Supplies, amount: "200" },
          { description: "Power", categoryId: ids.Utilities, amount: "100" },
        ],
      }),
      userId,
    );
    await openBill(testDb, draft.id, userId);
    await recordBillPayment(testDb, draft.id, billPaymentSchema.parse({ paymentDate: "2026-02-10", amount: "150", method: "check", bankAccountId: bankId, reference: "", notes: "" }), userId);
    expect(await categoryLines("vendor_payment")).toEqual([
      ["Supplies", "100.00", "0.00"],
      ["Utilities", "50.00", "0.00"],
    ]);
  });
});
