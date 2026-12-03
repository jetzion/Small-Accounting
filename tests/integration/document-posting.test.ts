import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BankAccount, JournalSourceType } from "@/generated/prisma/client";
import { accountIdByKey, seedChartOfAccounts } from "@/modules/accounting/chart";
import {
  billPaymentLines,
  customerPaymentLines,
  customerRefundLines,
  expenseLines,
  vendorRefundLines,
} from "@/modules/accounting/document-rules";
import { post, type PostingLine } from "@/modules/accounting/engine";
import { createBankAccount } from "@/modules/banking/accounts";
import { recordManualTransaction } from "@/modules/banking/transactions";
import { balanceSheet, profitAndLoss } from "@/modules/reporting/reports";
import { money } from "@/lib/money";
import { createTestUser, resetDb, testDb } from "../test-db";

/*
 * Phase 1 acceptance scenario (expected figures worked out by hand):
 * 2026-01-01  open Checking 5,000; Visa 0
 * 2026-01-10  invoice 1,000: partial payment 400      revenue   400
 * 2026-01-20  final payment 600                        revenue 1,000
 * 2026-01-25  refund 150 to the customer               revenue   850
 * 2026-02-01  card purchase 240 (Operating Expenses)   expense   240, Visa owes 240
 * 2026-02-15  card payment 240 from checking           expense   240, Visa owes 0
 * 2026-03-01  bill 300 (Operating 200, Equipment 100), partial payment 100
 *                                                      expense   340 (66.67 + 33.33)
 * 2026-03-05  vendor refund 40 to the card             expense   300, Visa owes -40
 * Net income 550. Checking 5,510 = Visa -40 + Opening equity 5,000 + income 550.
 */
let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let revenue: string;
let operating: string;
let equipment: string;

const d = (iso: string) => new Date(iso);

function postLines(sourceType: JournalSourceType, date: string, lines: PostingLine[]) {
  return testDb.$transaction((tx) =>
    post(tx, { date: d(date), memo: sourceType, sourceType, sourceId: randomUUID(), createdById: userId, lines }),
  );
}

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  revenue = await accountIdByKey(testDb, "business_revenue");
  operating = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  equipment = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6300" } })).id;
  const open = (name: string, kind: BankAccount["kind"], amount: string) =>
    createBankAccount(testDb, { name, kind, openingBalance: money(amount), openingBalanceDate: d("2026-01-01") }, userId);
  checking = await open("Checking", "checking", "5000");
  visa = await open("Visa", "credit_card", "0");
  const bank = checking.ledgerAccountId;
  const card = visa.ledgerAccountId;

  await postLines("customer_payment", "2026-01-10", customerPaymentLines({ amount: money("400"), depositAccountId: bank, revenueAccountId: revenue }));
  await postLines("customer_payment", "2026-01-20", customerPaymentLines({ amount: money("600"), depositAccountId: bank, revenueAccountId: revenue }));
  await postLines("customer_refund", "2026-01-25", customerRefundLines({ amount: money("150"), paidFromAccountId: bank, revenueAccountId: revenue }));
  await postLines("expense", "2026-02-01", expenseLines({ amount: money("240"), expenseAccountId: operating, paidFromAccountId: card }));
  await recordManualTransaction(
    testDb,
    { type: "card_payment", txnDate: d("2026-02-15"), amount: money("240"), fromBankAccountId: checking.id, toBankAccountId: visa.id },
    userId,
  );
  await postLines(
    "vendor_payment",
    "2026-03-01",
    billPaymentLines({
      amount: money("100"),
      paidBefore: money("0"),
      paidFromAccountId: bank,
      items: [
        { expenseAccountId: operating, amount: money("200") },
        { expenseAccountId: equipment, amount: money("100") },
      ],
    }),
  );
  await postLines("vendor_refund", "2026-03-05", vendorRefundLines({ amount: money("40"), expenseAccountId: operating, depositAccountId: card }));
});

afterAll(() => testDb.$disconnect());

const rows = (list: { name: string; amount: { toFixed: (n: number) => string } }[]) =>
  list.map((r) => `${r.name} ${r.amount.toFixed(2)}`);

describe("Phase 1 acceptance: payments, refunds, card purchase, bill payment", () => {
  it("recognizes revenue only as cash is received, net of refunds", async () => {
    const january = await profitAndLoss(testDb, d("2026-01-01"), d("2026-01-15"));
    expect(january.totalIncome.toFixed(2)).toBe("400.00");
    const quarter = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
    expect(rows(quarter.income)).toEqual(["Business Revenue 850.00"]);
  });

  it("counts the card purchase once, splits the partial bill payment, and nets the vendor refund", async () => {
    const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
    expect(rows(pl.expenses)).toEqual(["Operating Expenses 266.67", "Equipment Expense 33.33"]);
    expect([pl.totalExpenses, pl.netIncome].map((v) => v.toFixed(2))).toEqual(["300.00", "550.00"]);
  });

  it("leaves the card paid off after the card payment, then in credit after the refund", async () => {
    const afterPayment = await balanceSheet(testDb, d("2026-02-15"));
    expect(rows(afterPayment.liabilities)).toEqual([]);
    const end = await balanceSheet(testDb, d("2026-03-31"));
    expect(rows(end.liabilities)).toEqual(["Visa -40.00"]);
  });

  it("balances: Checking 5,510 = Visa -40 + equity 5,550", async () => {
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(rows(bs.assets)).toEqual(["Checking 5510.00"]);
    expect(bs.totalEquity.toFixed(2)).toBe("5550.00");
    expect(bs.totalAssets.toFixed(2)).toBe(bs.totalLiabilities.plus(bs.totalEquity).toFixed(2));
  });
});
