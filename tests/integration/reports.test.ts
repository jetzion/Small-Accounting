import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import type { EnteredTransactionType } from "@/modules/banking/labels";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction, voidManualTransaction } from "@/modules/banking/transactions";
import { balanceSheet, profitAndLoss, trialBalance, type ReportRow } from "@/modules/reporting/reports";
import { money } from "@/lib/money";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

/*
 * Scenario (expected figures worked out by hand):
 * 2025-01-01  open Checking 5,000, Savings 0, Visa 1,200 owed, Truck Loan 0
 * 2025-06-01  other income 2,000
 * 2025-09-01  loan received 10,000
 * 2025-12-01  loan payment 600 (interest 100)          -> 2025 net income 1,900
 * 2026-02-01  other income 500
 * 2026-02-05  other income 250, voided on 2026-02-10
 * 2026-03-01  loan payment 600 (interest 90)
 * 2026-03-15  owner distribution 1,000                  -> 2026 Q1 net income 410
 * 2026-04-01  transfer 2,000 checking -> savings        (after the Q1 reports)
 */
let checking: BankAccount;
let savings: BankAccount;
let loan: BankAccount;

const d = (iso: string) => new Date(iso);

async function txn(type: EnteredTransactionType, date: string, amount: string, accounts: { from?: BankAccount; to?: BankAccount }, interest?: string) {
  return recordManualTransaction(testDb, {
    type,
    txnDate: d(date),
    amount: money(amount),
    interestAmount: interest ? money(interest) : undefined,
    fromBankAccountId: accounts.from?.id,
    toBankAccountId: accounts.to?.id,
  }, userId);
}

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const open = (name: string, kind: BankAccount["kind"], amount: string) =>
    createBankAccount(testDb, { name, kind, openingBalance: money(amount), openingBalanceDate: d("2025-01-01") }, userId);
  checking = await open("Checking", "checking", "5000");
  savings = await open("Savings", "savings", "0");
  await open("Visa", "credit_card", "1200");
  loan = await open("Truck Loan", "loan", "0");

  await txn("other_income", "2025-06-01", "2000", { to: checking });
  await txn("loan_received", "2025-09-01", "10000", { from: loan, to: checking });
  await txn("loan_payment", "2025-12-01", "600", { from: checking, to: loan }, "100");
  await txn("other_income", "2026-02-01", "500", { to: checking });
  const mistake = await txn("other_income", "2026-02-05", "250", { to: checking });
  await voidManualTransaction(testDb, mistake.id, d("2026-02-10"), "duplicate", userId);
  await txn("loan_payment", "2026-03-01", "600", { from: checking, to: loan }, "90");
  await txn("owner_distribution", "2026-03-15", "1000", { from: checking });
  await txn("transfer", "2026-04-01", "2000", { from: checking, to: savings });
});

afterAll(() => testDb.$disconnect());

const rows = (list: ReportRow[]) => list.map((r) => `${r.name} ${r.amount.toFixed(2)}`);

describe("profitAndLoss", () => {
  it("reports 2025 on a cash basis", async () => {
    const pl = await profitAndLoss(testDb, d("2025-01-01"), d("2025-12-31"));
    expect(rows(pl.income)).toEqual(["Other Income 2000.00"]);
    expect(rows(pl.expenses)).toEqual(["Interest Expense 100.00"]);
    expect(pl.netIncome.toFixed(2)).toBe("1900.00");
  });

  it("reports 2026 Q1, with the voided income netting to zero", async () => {
    const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
    expect(rows(pl.income)).toEqual(["Other Income 500.00"]);
    expect(rows(pl.expenses)).toEqual(["Interest Expense 90.00"]);
    expect([pl.totalIncome, pl.totalExpenses, pl.netIncome].map((v) => v.toFixed(2))).toEqual(["500.00", "90.00", "410.00"]);
  });

  it("treats both range ends as inclusive", async () => {
    const day = await profitAndLoss(testDb, d("2026-02-01"), d("2026-02-01"));
    expect(day.totalIncome.toFixed(2)).toBe("500.00");
  });

  it("excludes transfers, loans, and owner distributions", async () => {
    const pl = await profitAndLoss(testDb, d("2025-01-01"), d("2026-12-31"));
    expect(pl.totalIncome.toFixed(2)).toBe("2500.00");
    expect(pl.totalExpenses.toFixed(2)).toBe("190.00");
  });
});

describe("balanceSheet as of 2026-03-31", () => {
  it("lists balances, retained earnings, and current-year income, and balances", async () => {
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(rows(bs.assets)).toEqual(["Checking 15300.00"]);
    expect(rows(bs.liabilities)).toEqual(["Visa 1200.00", "Truck Loan 8990.00"]);
    expect([...bs.assets, ...bs.liabilities].map((r) => `${r.name}: ${r.group}`)).toEqual(["Checking: cash", "Visa: credit_cards", "Truck Loan: loans_other"]);
    expect(bs.assets[0].bankAccountId).toBe(checking.id);
    expect(rows(bs.equity)).toEqual(["Owner Distributions -1000.00", "Opening Balance Equity 3800.00"]);
    expect(bs.retainedEarnings.toFixed(2)).toBe("1900.00");
    expect(bs.currentYearNetIncome.toFixed(2)).toBe("410.00");
    expect(bs.totalAssets.toFixed(2)).toBe("15300.00");
    expect(bs.totalLiabilities.plus(bs.totalEquity).toFixed(2)).toBe("15300.00");
  });

  it("balances on every day of the scenario", async () => {
    for (let t = d("2024-12-31").getTime(); t <= d("2026-04-30").getTime(); t += 86_400_000) {
      const bs = await balanceSheet(testDb, new Date(t));
      expect(bs.totalAssets.toFixed(2), new Date(t).toISOString()).toBe(bs.totalLiabilities.plus(bs.totalEquity).toFixed(2));
    }
  });

  it("moves prior-year income into retained earnings at year end", async () => {
    const dec31 = await balanceSheet(testDb, d("2025-12-31"));
    const jan1 = await balanceSheet(testDb, d("2026-01-01"));
    expect([dec31.retainedEarnings, dec31.currentYearNetIncome].map((v) => v.toFixed(2))).toEqual(["0.00", "1900.00"]);
    expect([jan1.retainedEarnings, jan1.currentYearNetIncome].map((v) => v.toFixed(2))).toEqual(["1900.00", "0.00"]);
  });
});

describe("trialBalance", () => {
  it("has equal debits and credits", async () => {
    const tb = await trialBalance(testDb, d("2026-12-31"));
    expect(tb.totalDebits.toFixed(2)).toBe(tb.totalCredits.toFixed(2));
    expect(tb.rows.length).toBeGreaterThan(0);
  });
});
