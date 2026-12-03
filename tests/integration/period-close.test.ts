import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { periodSchema, setBooksClosedThrough } from "@/modules/settings/period";
import { getSettings } from "@/modules/settings/settings";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let bankId: string;
const d = (iso: string) => new Date(iso);

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  bankId = (await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId)).id;
  await getSettings(testDb);
});

afterAll(() => testDb.$disconnect());

const income = (date: string) => recordManualTransaction(testDb, { type: "other_income", txnDate: d(date), amount: money("10"), toBankAccountId: bankId }, userId);

describe("closing the books while something posts", () => {
  it("refuses a posting into the period being closed, even if it started before the close committed", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let updated!: () => void;
    const closedInTx = new Promise<void>((r) => (updated = r));
    const closing = testDb.$transaction(async (tx) => {
      await tx.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: d("2026-03-31") } });
      updated();
      await held;
    });
    await closedInTx;
    const posting = income("2026-03-15");
    await new Promise((r) => setTimeout(r, 300));
    release();
    await closing;
    await expect(posting).rejects.toThrow("Books are closed through 2026-03-31.");
  });
});

describe("setBooksClosedThrough", () => {
  const today = d("2026-06-30");
  const set = (closedThrough: string, role = "admin", reason = "Quarter reviewed") =>
    setBooksClosedThrough(testDb, periodSchema.parse({ closedThrough, reason }), { id: userId, role }, today);

  it("closes and reopens, blocking and then allowing postings, with each change audited", async () => {
    await set("2026-03-31");
    await expect(income("2026-03-31")).rejects.toThrow("Books are closed through 2026-03-31.");
    await income("2026-04-01");
    await set("2026-02-28", "admin", "Fix a March deposit");
    await income("2026-03-31");
    await set("");
    const logs = await testDb.auditLog.findMany({ where: { recordType: "business_settings" }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => [l.action, l.reason, (l.after as { booksClosedThrough: string | null }).booksClosedThrough])).toEqual([
      ["close_period", "Quarter reviewed", "2026-03-31T00:00:00.000Z"],
      ["reopen_period", "Fix a March deposit", "2026-02-28T00:00:00.000Z"],
      ["reopen_period", "Quarter reviewed", null],
    ]);
  });

  it("refuses non-administrators, future dates, no change, and a missing reason", async () => {
    await expect(set("2026-03-31", "bookkeeper")).rejects.toThrow("Only an administrator can close or reopen periods.");
    await expect(set("2026-07-01")).rejects.toThrow("The closing date cannot be in the future.");
    await expect(set("")).rejects.toThrow("No period is closed.");
    await set("2026-03-31");
    await expect(set("2026-03-31")).rejects.toThrow("The books are already closed through that date.");
    expect(periodSchema.safeParse({ closedThrough: "2026-03-31", reason: " " }).success).toBe(false);
    expect((await getSettings(testDb)).booksClosedThrough?.toISOString().slice(0, 10)).toBe("2026-03-31");
  });
});
