import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { billSchema, createDraftBill, deleteDraftBill, openBill, updateDraftBill } from "@/modules/purchases/bills";
import { categorySchema, createCategory, setCategoryActive } from "@/modules/purchases/categories";
import { createVendor, setVendorArchived, vendorSchema } from "@/modules/purchases/vendors";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let vendorId: string;
let supplies: string;
let equipment: string;

const vendor = async (name: string) =>
  (await createVendor(testDb, vendorSchema.parse({ name, contactName: "", email: "", phone: "", address: "", taxId: "", termsDays: "", notes: "" }), userId)).id;
const category = async (name: string) => {
  const { id } = await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } });
  return (await createCategory(testDb, categorySchema.parse({ name, parentId: "", description: "", ledgerAccountId: id }), userId)).id;
};
const fields = (overrides: Record<string, unknown> = {}) => ({
  vendorId,
  billNumber: "",
  billDate: "2026-03-01",
  dueDate: "2026-03-31",
  description: "",
  notes: "",
  items: [
    { description: "Paper", categoryId: supplies, amount: "200" },
    { description: "Printer", categoryId: equipment, amount: "100" },
  ],
  ...overrides,
});
const draft = (overrides?: Record<string, unknown>) => createDraftBill(testDb, billSchema.parse(fields(overrides)), userId);

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  vendorId = await vendor("Office Depot");
  supplies = await category("Supplies");
  equipment = await category("Equipment");
});

afterAll(() => testDb.$disconnect());

describe("bill validation", () => {
  it("needs a due date on or after the bill date, items, and positive amounts", () => {
    const result = billSchema.safeParse(fields({ dueDate: "2026-02-28", items: [{ description: "", categoryId: "x", amount: "0" }] }));
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["dueDate", "items.0.description", "items.0.categoryId", "items.0.amount"]));
    expect(billSchema.safeParse(fields({ items: [] })).error!.issues[0].message).toBe("Add at least one item.");
  });

  it("the database refuses a zero line or a zero total", async () => {
    const bill = await draft();
    await expect(testDb.vendorBillItem.updateMany({ where: { billId: bill.id }, data: { amount: 0 } })).rejects.toThrow(/amount_check/);
    await expect(testDb.vendorBill.update({ where: { id: bill.id }, data: { total: 0 } })).rejects.toThrow(/amounts_check/);
  });
});

describe("draft bills", () => {
  it("totals the lines and audits create, edit, and delete", async () => {
    const bill = await draft({ billNumber: "OD-1001" });
    expect([bill.total.toFixed(2), bill.status, bill.billNumber]).toEqual(["300.00", "draft", "OD-1001"]);
    const edited = await updateDraftBill(testDb, bill.id, billSchema.parse(fields({ items: [{ description: "Paper", categoryId: supplies, amount: "49.99" }] })), userId);
    expect(edited.total.toFixed(2)).toBe("49.99");
    expect(await testDb.vendorBillItem.count({ where: { billId: bill.id } })).toBe(1);
    await deleteDraftBill(testDb, bill.id, userId);
    const logs = await testDb.auditLog.findMany({ where: { recordType: "vendor_bill" }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["create", "update", "delete"]);
  });

  it("refuses an archived vendor or an inactive category", async () => {
    await setCategoryActive(testDb, equipment, false, userId);
    await expect(draft()).rejects.toThrow("Choose an active category for every item.");
    await setCategoryActive(testDb, equipment, true, userId);
    await setVendorArchived(testDb, vendorId, true, userId);
    await expect(draft()).rejects.toThrow("Choose an active vendor.");
  });

  it("a bill number is unique per vendor; blank numbers may repeat", async () => {
    await draft({ billNumber: "1001" });
    await expect(draft({ billNumber: "1001" })).rejects.toThrow("This vendor already has a bill with that number.");
    const other = await vendor("Staples");
    await expect(draft({ vendorId: other, billNumber: "1001" })).resolves.toBeTruthy();
    await draft();
    await expect(draft()).resolves.toBeTruthy();
  });
});

describe("opening a bill", () => {
  it("locks it: no more edits or deletes", async () => {
    const bill = await draft();
    const opened = await openBill(testDb, bill.id, userId);
    expect([opened.status, opened.openedAt !== null]).toEqual(["open", true]);
    await expect(updateDraftBill(testDb, bill.id, billSchema.parse(fields()), userId)).rejects.toThrow("Only draft bills can be edited.");
    await expect(deleteDraftBill(testDb, bill.id, userId)).rejects.toThrow(/Only draft bills can be deleted/);
    await expect(openBill(testDb, bill.id, userId)).rejects.toThrow("This bill is already open.");
  });

  it("opens once when two requests arrive together", async () => {
    const bill = await draft();
    const results = await Promise.allSettled([openBill(testDb, bill.id, userId), openBill(testDb, bill.id, userId)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await testDb.auditLog.count({ where: { recordType: "vendor_bill", action: "update" } })).toBe(1);
  });
});
