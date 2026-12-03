import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getSettings, settingsSchema, updateSettings } from "@/modules/settings/settings";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
});

afterAll(() => testDb.$disconnect());

const form = settingsSchema.parse({
  legalName: "Acme Services LLC",
  dbaName: "Acme",
  address: "",
  phone: "",
  email: "billing@acme.test",
  website: "",
  taxId: "",
  invoicePrefix: "ACM",
  defaultTermsDays: "15",
  invoiceFooter: "",
  paymentInstructions: "Pay by ACH.",
  defaultBankAccountId: "",
});

describe("business settings", () => {
  it("creates the row once when first read by several requests at the same time", async () => {
    // A plain Prisma upsert (SELECT, then INSERT) failed in about 19 of 20 rounds of this.
    for (let round = 0; round < 10; round++) {
      await testDb.businessSettings.deleteMany();
      const reads = await Promise.all(Array.from({ length: 10 }, () => getSettings(testDb)));
      expect(reads.every((s) => s.id === 1)).toBe(true);
    }
    expect(await testDb.businessSettings.count()).toBe(1);
  });

  it("starts with defaults", async () => {
    const settings = await getSettings(testDb);
    expect([settings.legalName, settings.invoicePrefix, settings.defaultTermsDays]).toEqual(["", "INV", 30]);
  });

  it("saves the form and audits the change with before and after values", async () => {
    await updateSettings(testDb, form, userId);

    const saved = await getSettings(testDb);
    expect([saved.legalName, saved.invoicePrefix, saved.defaultTermsDays, saved.email]).toEqual([
      "Acme Services LLC",
      "ACM",
      15,
      "billing@acme.test",
    ]);

    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordType: "business_settings" } });
    expect([log.userId, log.action]).toEqual([userId, "update"]);
    expect(log.before).toMatchObject({ legalName: "", invoicePrefix: "INV" });
    expect(log.after).toMatchObject({ legalName: "Acme Services LLC", invoicePrefix: "ACM" });
  });

  it("rejects a default bank account that does not exist", async () => {
    await expect(
      updateSettings(testDb, { ...form, defaultBankAccountId: crypto.randomUUID() }, userId),
    ).rejects.toThrow("Choose an active bank or cash account.");
    expect(await testDb.auditLog.count()).toBe(0);
  });
});
