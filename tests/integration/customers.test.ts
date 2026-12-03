import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createCustomer,
  customerSchema,
  listCustomers,
  setCustomerArchived,
  updateCustomer,
} from "@/modules/sales/customers";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

const form = (fields: Record<string, string>) =>
  customerSchema.parse({
    type: "company",
    name: "",
    contactName: "",
    email: "",
    phone: "",
    billingAddress: "",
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

describe("customerSchema", () => {
  it("stores blank optional fields as null, including terms", () => {
    expect(form({ name: " Acme " })).toMatchObject({ name: "Acme", email: null, termsDays: null });
  });

  it("accepts explicit terms, including 0 (due on receipt)", () => {
    expect(form({ name: "Acme", termsDays: "0" }).termsDays).toBe(0);
    expect(form({ name: "Acme", termsDays: "45" }).termsDays).toBe(45);
  });

  it("rejects a blank name, bad email, and fractional terms", () => {
    const result = customerSchema.safeParse({ type: "company", name: "", email: "x", termsDays: "1.5" });
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["name", "email", "termsDays"]));
    expect(z.flattenError(result.error!).fieldErrors.termsDays).toEqual(["Enter whole days."]);
  });
});

describe("customer service", () => {
  it("creates, updates, and audits a customer", async () => {
    const created = await createCustomer(testDb, form({ name: "Acme", email: "ap@acme.test" }), userId);
    await updateCustomer(testDb, created.id, form({ name: "Acme Corp", email: "ap@acme.test", termsDays: "15" }), userId);

    const saved = await testDb.customer.findUniqueOrThrow({ where: { id: created.id } });
    expect([saved.name, saved.termsDays]).toEqual(["Acme Corp", 15]);

    const logs = await testDb.auditLog.findMany({ where: { recordId: created.id }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["create", "update"]);
    expect((logs[1].before as { name: string }).name).toBe("Acme");
  });

  it("hides archived customers from the default list and can restore them", async () => {
    const a = await createCustomer(testDb, form({ name: "Beta" }), userId);
    await createCustomer(testDb, form({ name: "Alpha" }), userId);

    await setCustomerArchived(testDb, a.id, true, userId);
    expect((await listCustomers(testDb)).map((c) => c.name)).toEqual(["Alpha"]);
    expect((await listCustomers(testDb, { includeArchived: true })).map((c) => c.name)).toEqual(["Alpha", "Beta"]);

    await setCustomerArchived(testDb, a.id, false, userId);
    expect((await listCustomers(testDb)).map((c) => c.name)).toEqual(["Alpha", "Beta"]);
  });
});
