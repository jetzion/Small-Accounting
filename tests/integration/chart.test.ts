import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_ACCOUNTS, seedChartOfAccounts } from "@/modules/accounting/chart";
import { resetLedger, testDb } from "../test-db";

beforeEach(resetLedger);
afterAll(() => testDb.$disconnect());

describe("seedChartOfAccounts", () => {
  it("creates every default account with its system key", async () => {
    await seedChartOfAccounts(testDb);
    const accounts = await testDb.ledgerAccount.findMany({ orderBy: { code: "asc" } });
    expect(accounts.map((a) => [a.code, a.type, a.systemKey ?? undefined])).toEqual(
      DEFAULT_ACCOUNTS.map((a) => [a.code, a.type, a.systemKey]),
    );
  });

  it("is safe to run twice and keeps user edits", async () => {
    await seedChartOfAccounts(testDb);
    await testDb.ledgerAccount.update({ where: { code: "6000" }, data: { name: "General Expenses" } });
    await seedChartOfAccounts(testDb);
    expect(await testDb.ledgerAccount.count()).toBe(DEFAULT_ACCOUNTS.length);
    expect((await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).name).toBe("General Expenses");
  });
});
