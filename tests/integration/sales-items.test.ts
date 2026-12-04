import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createSalesItem, listSalesItems, salesItemSchema, setSalesItemArchived, updateSalesItem } from "@/modules/sales/sales-items";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

const item = (fields: Record<string, string> = {}) =>
  salesItemSchema.parse({ name: "Consulting", description: "Hourly advice", unitPrice: "95", units: "1", ...fields });

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
});

afterAll(() => testDb.$disconnect());

describe("salesItemSchema", () => {
  it("requires a name, a price, and units above 0", () => {
    const result = salesItemSchema.safeParse({ name: " ", description: "", unitPrice: "abc", units: "0" });
    expect(Object.keys(z.flattenError(result.error!).fieldErrors).sort()).toEqual(["name", "unitPrice", "units"]);
    expect(item({ description: "" }).description).toBeNull();
  });
});

describe("sales items", () => {
  it("creates, updates, archives and restores an item, with an audit entry for each", async () => {
    const created = await createSalesItem(testDb, item(), userId);
    expect([created.unitPrice.toFixed(2), created.units.toFixed(2)]).toEqual(["95.00", "1.00"]);
    const updated = await updateSalesItem(testDb, created.id, item({ unitPrice: "110", units: "8" }), userId);
    expect([updated.unitPrice.toFixed(2), updated.units.toFixed(2)]).toEqual(["110.00", "8.00"]);

    await setSalesItemArchived(testDb, created.id, true, userId);
    expect(await listSalesItems(testDb)).toEqual([]);
    expect(await listSalesItems(testDb, { includeArchived: true })).toHaveLength(1);
    await setSalesItemArchived(testDb, created.id, false, userId);
    expect(await listSalesItems(testDb)).toHaveLength(1);
    expect(await testDb.auditLog.count({ where: { recordType: "sales_item" } })).toBe(4);
  });

  it("refuses a duplicate name", async () => {
    await createSalesItem(testDb, item(), userId);
    const other = await createSalesItem(testDb, item({ name: "Repairs" }), userId);
    await expect(createSalesItem(testDb, item(), userId)).rejects.toThrow("There is already an item named Consulting.");
    await expect(updateSalesItem(testDb, other.id, item(), userId)).rejects.toThrow("There is already an item named Consulting.");
  });
});
