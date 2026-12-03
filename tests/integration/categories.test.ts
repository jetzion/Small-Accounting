import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import {
  CategoryError,
  categorySchema,
  createCategory,
  importCategories,
  listCategories,
  setCategoryActive,
  updateCategory,
} from "@/modules/purchases/categories";
import type { Mapping } from "@/modules/purchases/category-import";
import { money } from "@/lib/money";
import { createBankAccount } from "@/modules/banking/accounts";
import { billSchema, createDraftBill } from "@/modules/purchases/bills";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let ops: string;
const account = async (code: string) => (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code } })).id;
const input = (name: string, parentId = "", ledgerAccountId = ops) => categorySchema.parse({ name, parentId, description: "", ledgerAccountId });
const names = async () => (await listCategories(testDb)).map((c) => (c.parent ? `  ${c.name}` : c.name));

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  ops = await account("6000");
});

afterAll(() => testDb.$disconnect());

describe("categories", () => {
  it("lists parents with their children, and audits create, edit, and deactivate", async () => {
    const vehicle = await createCategory(testDb, input("Vehicle"), userId);
    await createCategory(testDb, input("Fuel", vehicle.id), userId);
    const office = await createCategory(testDb, input("Office"), userId);
    await updateCategory(testDb, office.id, input("Office supplies"), userId);
    await setCategoryActive(testDb, office.id, false, userId);
    expect(await names()).toEqual(["Office supplies", "Vehicle", "  Fuel"]);
    expect((await listCategories(testDb))[0].isActive).toBe(false);
    const logs = await testDb.auditLog.findMany({ where: { recordType: "expense_category" }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["create", "create", "create", "update", "update"]);
  });

  it("refuses a non-expense account, a third level, and a duplicate name in any case", async () => {
    await expect(createCategory(testDb, input("Rent", "", await account("4000")), userId)).rejects.toThrow("Choose an active expense account.");
    const vehicle = await createCategory(testDb, input("Vehicle"), userId);
    const fuel = await createCategory(testDb, input("Fuel", vehicle.id), userId);
    await expect(createCategory(testDb, input("Diesel", fuel.id), userId)).rejects.toThrow("The parent must be a top-level category.");
    await expect(updateCategory(testDb, vehicle.id, input("Vehicle", vehicle.id), userId)).rejects.toThrow("cannot be its own parent");
    const office = await createCategory(testDb, input("Office"), userId);
    await expect(updateCategory(testDb, vehicle.id, input("Vehicle", office.id), userId)).rejects.toThrow("has subcategories");
    await expect(createCategory(testDb, input("vehicle"), userId)).rejects.toThrow('"Vehicle" already exists here.');
    // The same name under a different parent is fine.
    await expect(createCategory(testDb, input("Fuel", office.id), userId)).resolves.toBeTruthy();
  });

  it("the database refuses two top-level categories with the same name", async () => {
    await createCategory(testDb, input("Vehicle"), userId);
    await expect(testDb.expenseCategory.create({ data: { name: "Vehicle", ledgerAccountId: ops } })).rejects.toThrow(/Unique constraint/);
  });

  it("refuses to delete a parent that has children", async () => {
    const vehicle = await createCategory(testDb, input("Vehicle"), userId);
    await createCategory(testDb, input("Fuel", vehicle.id), userId);
    await expect(testDb.expenseCategory.delete({ where: { id: vehicle.id } })).rejects.toThrow();
  });
});

describe("importCategories", () => {
  const mapping: Mapping = { name: 1, parent: 0, description: 2, account: 3 };
  const header = ["Category", "Subcategory", "Description", "GL"];

  it("creates parents and children in one go, with accounts by code", async () => {
    await createCategory(testDb, input("Travel"), userId);
    const table = [header, ["Vehicle", "Fuel", "Gas", ""], ["Vehicle", "Repairs", "", "6000"], ["Travel", "Hotels", "", "6100"], ["", "Software", "", ""]];
    const plan = await importCategories(testDb, table, mapping, ops, userId);
    expect(plan.errors).toEqual([]);
    expect(await names()).toEqual(["Software", "Travel", "  Hotels", "Vehicle", "  Fuel", "  Repairs"]);
    const hotels = await testDb.expenseCategory.findFirstOrThrow({ where: { name: "Hotels" }, include: { ledgerAccount: true } });
    expect(hotels.ledgerAccount.code).toBe("6100");
  });

  it("creates nothing when any row has an error", async () => {
    const table = [header, ["Vehicle", "Fuel", "", ""], ["Vehicle", "", "", ""], ["Vehicle", "fuel", "", ""]];
    const plan = await importCategories(testDb, table, mapping, ops, userId);
    expect(plan.errors).toEqual([
      { line: 3, message: "Name is missing." },
      { line: 4, message: "Duplicate of line 2." },
    ]);
    expect(await testDb.expenseCategory.count()).toBe(0);
  });

  it("does not accept a non-expense default account", async () => {
    const plan = await importCategories(testDb, [header, ["", "Software", "", ""]], mapping, await account("4000"), userId);
    expect(plan.errors).toEqual([{ line: 2, message: "No account: choose a default expense account." }]);
  });

  it("reports the same file imported twice at the same time as a duplicate", async () => {
    // Several rounds: a single round of 3 hit the unique-index race only about 1 time in 3.
    for (let round = 0; round < 5; round++) {
      const table = [header, ["", `Software ${round}`, "", ""]];
      const results = await Promise.allSettled([1, 2, 3, 4].map(() => importCategories(testDb, table, mapping, ops, userId)));
      const created = results.filter((r) => r.status === "fulfilled" && r.value.errors.length === 0);
      expect(created).toHaveLength(1);
      for (const r of results.filter((r) => r.status === "rejected")) expect(r.reason).toBeInstanceOf(CategoryError);
    }
    expect(await testDb.expenseCategory.count()).toBe(5);
  });
});

describe("deactivating a parent", () => {
  it("makes its subcategories unusable until the parent is reactivated, and a subcategory cannot be reactivated first", async () => {
    const travel = await createCategory(testDb, input("Travel"), userId);
    const airfare = await createCategory(testDb, input("Airfare", travel.id), userId);
    const bank = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
    const vendor = await createVendor(testDb, vendorSchema.parse({ name: "Airline", contactName: "", email: "", phone: "", taxId: "", termsDays: "", address: "", notes: "" }), userId);
    const expense = () =>
      createExpense(testDb, expenseSchema.parse({ expenseDate: "2026-03-01", vendorId: "", description: "Flight", categoryId: airfare.id, amount: "300", method: "card", bankAccountId: bank.id, reference: "", notes: "" }), true, userId);
    const bill = () =>
      createDraftBill(testDb, billSchema.parse({ vendorId: vendor.id, billNumber: "", billDate: "2026-03-01", dueDate: "2026-03-31", description: "", notes: "", items: [{ description: "Flight", categoryId: airfare.id, amount: "300" }] }), userId);

    await setCategoryActive(testDb, travel.id, false, userId);
    await expect(expense()).rejects.toThrow("Choose an active category.");
    await expect(bill()).rejects.toThrow("Choose an active category for every item.");

    await setCategoryActive(testDb, airfare.id, false, userId);
    await expect(setCategoryActive(testDb, airfare.id, true, userId)).rejects.toThrow("Reactivate its parent, Travel, first.");
    await setCategoryActive(testDb, travel.id, true, userId);
    await setCategoryActive(testDb, airfare.id, true, userId);
    await expect(expense()).resolves.toMatchObject({ status: "posted" });
    await expect(bill()).resolves.toMatchObject({ status: "draft" });
  });
});
