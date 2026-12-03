import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LedgerError, post, reverse, type PostingLine } from "@/modules/accounting/engine";
import { money } from "@/lib/money";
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

const payment = (amount = "100.00"): PostingLine[] => [
  { accountId: bank, debit: money(amount) },
  { accountId: revenue, credit: money(amount) },
];

function postPayment(opts: { date?: string; sourceId?: string; lines?: PostingLine[] } = {}) {
  return testDb.$transaction((tx) =>
    post(tx, {
      date: new Date(opts.date ?? "2026-03-10"),
      memo: "Payment",
      sourceType: "customer_payment",
      sourceId: opts.sourceId ?? randomUUID(),
      createdById: userId,
      lines: opts.lines ?? payment(),
    }),
  );
}

const reverseEntry = (id: string, date = "2026-03-20") =>
  testDb.$transaction((tx) => reverse(tx, id, new Date(date), "entered twice", userId));

/** Net debit minus credit per account code. */
async function balances() {
  const lines = await testDb.journalEntryLine.findMany({ include: { ledgerAccount: true } });
  const totals: Record<string, string> = {};
  for (const l of lines) {
    const code = l.ledgerAccount.code;
    totals[code] = money(totals[code] ?? "0").plus(l.debit).minus(l.credit).toFixed(2);
  }
  return totals;
}

describe("post", () => {
  it("writes a balanced entry with its lines", async () => {
    const entry = await postPayment();
    const lines = await testDb.journalEntryLine.findMany({ where: { journalEntryId: entry.id } });
    expect(lines).toHaveLength(2);
    expect(await balances()).toEqual({ "1000": "100.00", "4000": "-100.00" });
  });

  it.each([
    ["unbalanced", () => [{ accountId: bank, debit: money("100") }, { accountId: revenue, credit: money("99.99") }], /do not equal/],
    ["single line", () => [{ accountId: bank, debit: money("100") }], /at least two lines/],
    ["both sides", () => [{ accountId: bank, debit: money("1"), credit: money("1") }, { accountId: revenue, credit: money("0") }], /either a debit or a credit/],
    ["zero line", () => [{ accountId: bank }, { accountId: revenue }], /either a debit or a credit/],
    ["negative", () => [{ accountId: bank, debit: money("-5") }, { accountId: revenue, credit: money("-5") }], /negative/],
  ])("rejects %s lines before touching the database", async (_label, lines, message) => {
    const attempt = postPayment({ lines: lines() as PostingLine[] });
    await expect(attempt).rejects.toThrow(LedgerError);
    await expect(attempt).rejects.toThrow(message);
    expect(await testDb.journalEntry.count()).toBe(0);
  });

  it("rejects posting the same source twice", async () => {
    const sourceId = randomUUID();
    await postPayment({ sourceId });
    await expect(postPayment({ sourceId })).rejects.toThrow(/already been posted/);
    expect(await testDb.journalEntry.count()).toBe(1);
  });
});

describe("closed periods", () => {
  beforeEach(() => testDb.businessSettings.create({ data: { booksClosedThrough: new Date("2026-03-31") } }));

  it("rejects posting on or before the closing date", async () => {
    await expect(postPayment({ date: "2026-03-31" })).rejects.toThrow(/closed through 2026-03-31/);
    await expect(postPayment({ date: "2026-01-02" })).rejects.toThrow(LedgerError);
  });

  it("allows posting after the closing date", async () => {
    await postPayment({ date: "2026-04-01" });
    expect(await testDb.journalEntry.count()).toBe(1);
  });

  it("rejects a reversal dated in the closed period", async () => {
    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: null } });
    const entry = await postPayment({ date: "2026-03-10" });
    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: new Date("2026-03-31") } });
    await expect(reverseEntry(entry.id, "2026-03-15")).rejects.toThrow(/closed/);
    await reverseEntry(entry.id, "2026-04-02");
    expect(await testDb.journalEntry.count()).toBe(2);
  });
});

describe("reverse", () => {
  it("posts a mirrored, linked entry that nets every account to zero", async () => {
    const original = await postPayment();
    const reversal = await reverseEntry(original.id);
    expect(reversal.reversesId).toBe(original.id);
    expect(reversal.sourceId).toBe(original.sourceId);
    expect(reversal.memo).toBe("Reversal: entered twice");
    expect(await balances()).toEqual({ "1000": "0.00", "4000": "0.00" });
  });

  it("rejects reversing an entry twice", async () => {
    const original = await postPayment();
    await reverseEntry(original.id);
    await expect(reverseEntry(original.id)).rejects.toThrow(/already been reversed/);
  });

  it("rejects reversing a reversal", async () => {
    const original = await postPayment();
    const reversal = await reverseEntry(original.id);
    await expect(reverseEntry(reversal.id)).rejects.toThrow(/cannot itself be reversed/);
  });
});
