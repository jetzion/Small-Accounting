import { beforeAll, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { profitAndLoss } from "@/modules/reporting/reports";
import { scheduleC } from "@/modules/reporting/schedule-c";
import { createTestUser, resetDb, testDb } from "../test-db";

const from = new Date("2026-01-01");
const to = new Date("2026-12-31");

beforeAll(async () => {
  await resetDb();
  const userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const checking = (await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: from }, userId)).id;
  const opex = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  const category = async (name: string, parentId = "") => (await createCategory(testDb, categorySchema.parse({ name, parentId, description: "", ledgerAccountId: opex }), userId)).id;
  const office = await category("Office Supplies");
  const paper = await category("Paper", office);
  const utilities = await category("Utilities");
  await category("Advertising");
  const spend = (categoryId: string, amount: string, bankAccountId: string) =>
    createExpense(testDb, expenseSchema.parse({ expenseDate: "2026-03-01", vendorId: "", description: "Buy", categoryId, amount, method: "card", bankAccountId, reference: "", notes: "" }), true, userId);
  await spend(paper, "120", checking);
  await spend(office, "30", checking);
  await spend(utilities, "200", checking);
  await spend(utilities, "75", "owner");
  await recordManualTransaction(testDb, { type: "other_income", txnDate: new Date("2026-04-01"), amount: money("1000"), toBankAccountId: checking }, userId);
});

describe("scheduleC", () => {
  it("leaves out empty categories, rolls subcategories up, splits business from owner, and nets to the P&L's net income", async () => {
    const s = await scheduleC(testDb, from, to);
    expect(s.rows.map((r) => `${r.category}: ${r.business} / ${r.owner}`)).toEqual(["Office Supplies: 150 / 0", "Utilities: 200 / 75"]);
    expect([`${s.totalBusiness}`, `${s.totalOwner}`, `${s.totalExpenses}`, `${s.income}`, `${s.net}`]).toEqual(["350", "75", "425", "1000", "575"]);
    expect(`${s.net}`).toBe(`${(await profitAndLoss(testDb, from, to)).netIncome}`);
  });
});
