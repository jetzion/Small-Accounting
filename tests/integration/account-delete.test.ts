import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccountKind } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { deleteBankAccount } from "@/modules/banking/account-delete";
import { correctOpeningBalance, createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { createTestUser, resetDb, testDb } from "../test-db";

let admin: { id: string; role: string };

beforeEach(async () => {
  await resetDb();
  admin = { id: await createTestUser(), role: "admin" };
  await seedChartOfAccounts(testDb);
});

afterAll(() => testDb.$disconnect());

const open = (name: string, amount: string, kind: BankAccountKind = "checking") =>
  createBankAccount(testDb, { name, kind, openingBalance: money(amount), openingBalanceDate: new Date("2026-01-01") }, admin.id);

/** Sum of debits minus credits on Opening Balance Equity. */
async function openingEquity() {
  const lines = await testDb.journalEntryLine.findMany({ where: { ledgerAccount: { systemKey: "opening_balance_equity" } } });
  return lines.reduce((t, l) => t.plus(l.debit).minus(l.credit), money("0")).toFixed(2);
}

describe("deleteBankAccount", () => {
  it("removes an unused account with its ledger account, opening entry, and corrections, and keeps a copy in the audit log", async () => {
    const keep = await open("Checking", "500");
    const mistake = await open("Chekcing", "1000");
    await correctOpeningBalance(testDb, mistake.id, money("1200"), admin.id);

    await deleteBankAccount(testDb, mistake.id, admin);

    expect(await testDb.bankAccount.findMany({ select: { id: true } })).toEqual([{ id: keep.id }]);
    expect(await testDb.ledgerAccount.count({ where: { id: mistake.ledgerAccountId } })).toBe(0);
    expect(await testDb.manualTransaction.count()).toBe(0);
    expect(await testDb.journalEntry.count()).toBe(1);
    expect(await openingEquity()).toBe("-500.00");
    const log = await testDb.auditLog.findFirstOrThrow({ where: { action: "delete", recordType: "bank_account", recordId: mistake.id } });
    expect(JSON.stringify(log.before)).toContain("Opening balance: Chekcing");
  });

  it("deletes an account with a zero opening balance, which posted nothing", async () => {
    const empty = await open("Spare", "0");
    await deleteBankAccount(testDb, empty.id, admin);
    expect(await testDb.bankAccount.count()).toBe(0);
  });

  it("refuses an account with transactions or a draft expense, the default deposit account, closed books, and non-administrators", async () => {
    const used = await open("Used", "100");
    await recordManualTransaction(testDb, { type: "owner_contribution", txnDate: new Date("2026-02-01"), amount: money("50"), toBankAccountId: used.id }, admin.id);
    await expect(deleteBankAccount(testDb, used.id, admin)).rejects.toThrow("This account has transactions");

    const drafted = await open("Drafted", "0");
    const ledgerAccountId = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
    const categoryId = (await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId }), admin.id)).id;
    const draft = { expenseDate: "2026-02-01", vendorId: "", description: "Paper", categoryId, amount: "10", method: "card", bankAccountId: drafted.id, reference: "", notes: "" };
    await createExpense(testDb, expenseSchema.parse(draft), false, admin.id);
    await expect(deleteBankAccount(testDb, drafted.id, admin)).rejects.toThrow("This account has transactions");

    const fresh = await open("Fresh", "100");
    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { defaultBankAccountId: fresh.id }, update: { defaultBankAccountId: fresh.id } });
    await expect(deleteBankAccount(testDb, fresh.id, admin)).rejects.toThrow("default deposit account");

    await testDb.businessSettings.update({ where: { id: 1 }, data: { defaultBankAccountId: null, booksClosedThrough: new Date("2026-01-31") } });
    await expect(deleteBankAccount(testDb, fresh.id, admin)).rejects.toThrow("closed books");

    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: null } });
    await expect(deleteBankAccount(testDb, fresh.id, { ...admin, role: "user" })).rejects.toThrow("Only an administrator");
    expect(await testDb.bankAccount.count()).toBe(3);
  });
});
