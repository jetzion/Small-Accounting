import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createVendor,
  vendorSchema,
  listVendors,
  setVendorArchived,
  updateVendor,
} from "@/modules/purchases/vendors";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

const form = (fields: Record<string, string>) =>
  vendorSchema.parse({
    name: "",
    contactName: "",
    email: "",
    phone: "",
    address: "",
    taxId: "",
    termsDays: "",
    notes: "",
    ...fields,
  });

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
});

afterAll(() => testDb.$disconnect());

describe("vendorSchema", () => {
  it("stores blank optional fields as null, including terms", () => {
    expect(form({ name: " Acme " })).toMatchObject({ name: "Acme", email: null, termsDays: null });
  });

  it("accepts explicit terms, including 0 (due on receipt)", () => {
    expect(form({ name: "Acme", termsDays: "0" }).termsDays).toBe(0);
    expect(form({ name: "Acme", termsDays: "45" }).termsDays).toBe(45);
  });

  it("rejects a blank name, bad email, and fractional terms", () => {
    const result = vendorSchema.safeParse({ name: "", email: "x", termsDays: "1.5" });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["name", "email", "termsDays"]));
    expect(z.flattenError(result.error!).fieldErrors.termsDays).toEqual(["Enter whole days."]);
  });
});

describe("vendor service", () => {
  it("creates, updates, and audits a vendor", async () => {
    const created = await createVendor(testDb, form({ name: "Acme", email: "ap@acme.test" }), userId);
    await updateVendor(testDb, created.id, form({ name: "Acme Corp", email: "ap@acme.test", termsDays: "15" }), userId);

    const saved = await testDb.vendor.findUniqueOrThrow({ where: { id: created.id } });
    expect([saved.name, saved.termsDays]).toEqual(["Acme Corp", 15]);

    const logs = await testDb.auditLog.findMany({ where: { recordId: created.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["create", "update"]);
    expect((logs[1].before as { name: string }).name).toBe("Acme");
  });

  it("hides archived vendors from the default list and can restore them", async () => {
    const a = await createVendor(testDb, form({ name: "Beta" }), userId);
    await createVendor(testDb, form({ name: "Alpha" }), userId);

    await setVendorArchived(testDb, a.id, true, userId);
    expect((await listVendors(testDb)).map((c) => c.name)).toEqual(["Alpha"]);
    expect((await listVendors(testDb, { includeArchived: true })).map((c) => c.name)).toEqual(["Alpha", "Beta"]);

    await setVendorArchived(testDb, a.id, false, userId);
    expect((await listVendors(testDb)).map((c) => c.name)).toEqual(["Alpha", "Beta"]);
  });
});
