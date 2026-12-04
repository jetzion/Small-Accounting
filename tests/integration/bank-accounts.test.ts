import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccountKind } from "@/generated/prisma/client";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { LedgerError } from "@/modules/accounting/engine";
import { BankAccountError, bankAccountSchema, correctOpeningBalance, createBankAccount, openingBalanceSchema } from "@/modules/banking/accounts";
import { accountBalances } from "@/modules/banking/history";
import { voidManualTransaction } from "@/modules/banking/transactions";
import { money, sum } from "@/lib/money";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
});

afterAll(() => testDb.$disconnect());

const open = (name: string, kind: BankAccountKind, amount: string) =>
  createBankAccount(testDb, { name, kind, openingBalance: money(amount), openingBalanceDate: new Date("2026-01-01") }, userId);

/** Lines of the opening entry as "code debit credit" strings. */
async function openingLines(bankAccountId: string) {
  const entry = await testDb.journalEntry.findFirstOrThrow({
    where: { sourceType: "opening_balance", sourceId: bankAccountId },
    include: { lines: { include: { ledgerAccount: true } } },
  });
  return entry.lines.map((l) => `${l.ledgerAccount.code} ${l.debit.toFixed(2)} ${l.credit.toFixed(2)}`).sort();
}

/** Total balance of accounts of one type, in that type's normal direction. */
async function totalOf(type: "ASSET" | "LIABILITY" | "EQUITY") {
  const lines = await testDb.journalEntryLine.findMany({ where: { ledgerAccount: { type } } });
  const net = sum(lines.map((l) => l.debit.minus(l.credit)));
  return type === "ASSET" ? net : net.negated();
}

describe("createBankAccount", () => {
  it("creates a checking account with its own asset ledger account", async () => {
    const account = await open("Main Checking", "checking", "5000");
    const ledger = await testDb.ledgerAccount.findUniqueOrThrow({ where: { id: account.ledgerAccountId } });
    expect([ledger.code, ledger.name, ledger.type]).toEqual(["1000", "Main Checking", "ASSET"]);
    expect(await openingLines(account.id)).toEqual(["1000 5000.00 0.00", "3900 0.00 5000.00"]);
  });

  it("records credit card and loan balances owed as liabilities", async () => {
    const card = await open("Visa", "credit_card", "1200");
    const loan = await open("Truck Loan", "loan", "10000");
    expect(await openingLines(card.id)).toEqual(["2000 0.00 1200.00", "3900 1200.00 0.00"]);
    expect(await openingLines(loan.id)).toEqual(["2001 0.00 10000.00", "3900 10000.00 0.00"]);
  });

  it("records an overdrawn checking account as a credit", async () => {
    const account = await open("Overdrawn", "checking", "-50");
    expect(await openingLines(account.id)).toEqual(["1000 0.00 50.00", "3900 50.00 0.00"]);
  });

  it("posts nothing for a zero opening balance", async () => {
    await open("Petty Cash", "cash", "0");
    expect(await testDb.journalEntry.count()).toBe(0);
  });

  it("keeps Assets = Liabilities + Equity, with equity equal to net worth", async () => {
    await open("Checking", "checking", "5000");
    await open("Savings", "savings", "12000.50");
    await open("Visa", "credit_card", "1200");
    await open("Truck Loan", "loan", "10000");

    const assets = await totalOf("ASSET");
    const liabilities = await totalOf("LIABILITY");
    const equity = await totalOf("EQUITY");
    expect(assets.toFixed(2)).toBe("17000.50");
    expect(liabilities.toFixed(2)).toBe("11200.00");
    expect(equity.toFixed(2)).toBe("5800.50");
    expect(assets.equals(liabilities.plus(equity))).toBe(true);
  });

  it("creates nothing when the opening date is in a closed period", async () => {
    await testDb.businessSettings.create({ data: { booksClosedThrough: new Date("2026-06-30") } });
    await expect(open("Checking", "checking", "100")).rejects.toThrow(/closed/);
    expect(await testDb.bankAccount.count()).toBe(0);
    expect(await testDb.ledgerAccount.count({ where: { code: "1000" } })).toBe(0);
  });
});

describe("bankAccountSchema", () => {
  const form = (fields: Record<string, string>) =>
    bankAccountSchema.safeParse({ name: "Checking", kind: "checking", institution: "", description: "", openingBalance: "", openingBalanceDate: "2026-01-01", ...fields });

  it("reads a blank opening balance as 0 and allows a negative one", () => {
    expect(form({}).data?.openingBalance.toFixed(2)).toBe("0.00");
    expect(form({ openingBalance: "-25.50" }).data?.openingBalance.toFixed(2)).toBe("-25.50");
    expect(form({}).data?.institution).toBeNull();
  });

  it("rejects a blank name, an unknown type, and malformed amounts", () => {
    expect(form({ name: " " }).success).toBe(false);
    expect(form({ kind: "brokerage" }).success).toBe(false);
    expect(form({ openingBalance: "1,500" }).success).toBe(false);
    expect(form({ openingBalance: "10.555" }).success).toBe(false);
  });
});

describe("correctOpeningBalance", () => {
  const balanceOn = async (id: string, date: string) => (await accountBalances(testDb, new Date(date))).find((a) => a.id === id)!.balance.toFixed(2);
  const correctionLines = async (id: string) => {
    const entry = await testDb.journalEntry.findFirstOrThrow({ where: { sourceType: "manual_transaction", sourceId: id }, include: { lines: { include: { ledgerAccount: true } } } });
    return { date: entry.date.toISOString().slice(0, 10), lines: entry.lines.map((l) => `${l.ledgerAccount.code} ${l.debit.toFixed(2)} ${l.credit.toFixed(2)}`).sort() };
  };

  it("posts the difference on the opening date against Opening Balance Equity and keeps the corrected figure", async () => {
    const checking = await open("Checking", "checking", "5000");
    const up = await correctOpeningBalance(testDb, checking.id, money("5250.75"), userId);
    expect(up).toMatchObject({ type: "opening_balance_correction", toBankAccountId: checking.id, fromBankAccountId: null, memo: "Opening balance of Checking corrected from $5,000.00 to $5,250.75" });
    expect(await correctionLines(up.id)).toEqual({ date: "2026-01-01", lines: ["1000 250.75 0.00", "3900 0.00 250.75"] });
    expect(await balanceOn(checking.id, "2026-01-01")).toBe("5250.75");

    const down = await correctOpeningBalance(testDb, checking.id, money("4900"), userId);
    expect(down).toMatchObject({ fromBankAccountId: checking.id, toBankAccountId: null });
    expect(down.amount.toFixed(2)).toBe("350.75");
    expect(await balanceOn(checking.id, "2026-01-01")).toBe("4900.00");
    expect((await testDb.bankAccount.findUniqueOrThrow({ where: { id: checking.id } })).openingBalance.toFixed(2)).toBe("4900.00");
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordType: "bank_account", recordId: checking.id, action: "update" }, orderBy: { createdAt: "desc" } });
    expect(log.reason).toBe("Opening balance of Checking corrected from $5,250.75 to $4,900.00");
  });

  it("corrects an amount owed on a card, and an account opened at zero", async () => {
    const card = await open("Visa", "credit_card", "1200");
    const more = await correctOpeningBalance(testDb, card.id, money("1300"), userId);
    expect(more).toMatchObject({ fromBankAccountId: card.id });
    expect(await correctionLines(more.id)).toEqual({ date: "2026-01-01", lines: ["2000 0.00 100.00", "3900 100.00 0.00"] });
    expect(await balanceOn(card.id, "2026-01-01")).toBe("1300.00");

    const savings = await open("Savings", "savings", "0");
    await correctOpeningBalance(testDb, savings.id, money("-20"), userId);
    expect(await balanceOn(savings.id, "2026-01-01")).toBe("-20.00");
    expect((await totalOf("ASSET")).minus(await totalOf("LIABILITY")).minus(await totalOf("EQUITY")).toFixed(2)).toBe("0.00");
  });

  it("refuses no change, and a correction in closed books, leaving nothing behind", async () => {
    const checking = await open("Checking", "checking", "5000");
    await expect(correctOpeningBalance(testDb, checking.id, money("5000.00"), userId)).rejects.toThrow(new BankAccountError("That is already the opening balance."));
    await testDb.businessSettings.create({ data: { booksClosedThrough: new Date("2026-06-30") } });
    await expect(correctOpeningBalance(testDb, checking.id, money("6000"), userId)).rejects.toThrow(/closed/);
    expect(await testDb.manualTransaction.count()).toBe(0);
    expect((await testDb.bankAccount.findUniqueOrThrow({ where: { id: checking.id } })).openingBalance.toFixed(2)).toBe("5000.00");
  });

  it("cannot be voided", async () => {
    const checking = await open("Checking", "checking", "5000");
    const fix = await correctOpeningBalance(testDb, checking.id, money("5100"), userId);
    await expect(voidManualTransaction(testDb, fix.id, new Date("2026-02-01"), "oops", userId)).rejects.toThrow(
      new LedgerError("An opening balance correction cannot be voided; correct the opening balance again on its bank account."),
    );
  });

  it("parses a signed amount and rejects a blank or malformed one", () => {
    expect(openingBalanceSchema.parse({ openingBalance: " -25.5 " }).openingBalance.toFixed(2)).toBe("-25.50");
    for (const v of ["", "abc", "1.234"]) expect(openingBalanceSchema.safeParse({ openingBalance: v }).success).toBe(false);
  });
});
