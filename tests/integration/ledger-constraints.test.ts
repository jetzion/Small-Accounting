import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

let bank: string;
let revenue: string;

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  bank = (await testDb.ledgerAccount.create({ data: { code: "1000", name: "Checking", type: "ASSET" } })).id;
  revenue = (await testDb.ledgerAccount.create({ data: { code: "4000", name: "Revenue", type: "INCOME" } })).id;
});

afterAll(() => testDb.$disconnect());

/** Create a journal entry with the given lines inside one transaction. */
function postEntry(lines: { accountId: string; debit: string; credit: string }[], sourceId = randomUUID(), reversesId?: string) {
  return testDb.$transaction(async (tx) => {
    const entry = await tx.journalEntry.create({
      data: { date: new Date("2026-01-15"), memo: "test", sourceType: "customer_payment", sourceId, reversesId, createdById: userId },
    });
    for (const line of lines) {
      await tx.journalEntryLine.create({
        data: { journalEntryId: entry.id, ledgerAccountId: line.accountId, debit: line.debit, credit: line.credit },
      });
    }
    return entry;
  });
}

const balanced = () => [
  { accountId: bank, debit: "100.00", credit: "0" },
  { accountId: revenue, debit: "0", credit: "100.00" },
];

describe("ledger balance trigger", () => {
  it("commits a balanced entry", async () => {
    await postEntry(balanced());
    expect(await testDb.journalEntryLine.count()).toBe(2);
  });

  it("rejects an unbalanced entry at commit and keeps nothing", async () => {
    await expect(
      postEntry([
        { accountId: bank, debit: "100.00", credit: "0" },
        { accountId: revenue, debit: "0", credit: "99.99" },
      ]),
    ).rejects.toThrow(/unbalanced/);
    expect(await testDb.journalEntry.count()).toBe(0);
    expect(await testDb.journalEntryLine.count()).toBe(0);
  });

  it("rejects deleting a line from a posted entry", async () => {
    const entry = await postEntry(balanced());
    const line = await testDb.journalEntryLine.findFirstOrThrow({ where: { journalEntryId: entry.id } });
    await expect(testDb.journalEntryLine.delete({ where: { id: line.id } })).rejects.toThrow(/unbalanced/);
  });
});

describe("line amount check", () => {
  it.each([
    ["both sides set", "10", "10"],
    ["neither side set", "0", "0"],
    ["negative debit", "-10", "0"],
  ])("rejects a line with %s", async (_label, debit, credit) => {
    await expect(postEntry([{ accountId: bank, debit, credit }])).rejects.toThrow(/one_side_check/);
  });
});

describe("one original posting per source", () => {
  it("rejects a second original entry for the same source", async () => {
    const sourceId = randomUUID();
    await postEntry(balanced(), sourceId);
    await expect(postEntry(balanced(), sourceId)).rejects.toThrow(/source_original_key|Unique constraint/);
  });

  it("allows a reversal entry for the same source", async () => {
    const sourceId = randomUUID();
    const original = await postEntry(balanced(), sourceId);
    await postEntry(
      [
        { accountId: revenue, debit: "100.00", credit: "0" },
        { accountId: bank, debit: "0", credit: "100.00" },
      ],
      sourceId,
      original.id,
    );
    expect(await testDb.journalEntry.count({ where: { sourceId } })).toBe(2);
  });
});
