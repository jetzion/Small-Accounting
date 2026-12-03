import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AccountType, BankAccount } from "@/generated/prisma/client";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { setBankAccountActive } from "@/modules/banking/accounts";
import { accountHistory } from "@/modules/banking/history";
import { listManualTransactions, manualTransactionSchema, recordManualTransaction, voidManualTransaction, type NewManualTransaction } from "@/modules/banking/transactions";
import { money, sum } from "@/lib/money";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;

let checking: BankAccount;
let savings: BankAccount;
let card: BankAccount;
let loan: BankAccount;

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const open = (name: string, kind: BankAccount["kind"], amount: string) =>
    createBankAccount(testDb, { name, kind, openingBalance: money(amount), openingBalanceDate: new Date("2026-01-01") }, userId);
  checking = await open("Checking", "checking", "5000");
  savings = await open("Savings", "savings", "0");
  card = await open("Visa", "credit_card", "1200");
  loan = await open("Truck Loan", "loan", "0");
});

afterAll(() => testDb.$disconnect());

const record = ({ amount, interest, ...rest }: Omit<NewManualTransaction, "txnDate" | "amount"> & { amount: string; interest?: string }) =>
  recordManualTransaction(testDb, {
    ...rest,
    txnDate: new Date("2026-02-15"),
    amount: money(amount),
    interestAmount: interest ? money(interest) : undefined,
  }, userId);

/** Balance of one money account, in its normal direction (owed for liabilities). */
async function balance(account: BankAccount) {
  const lines = await testDb.journalEntryLine.findMany({ where: { ledgerAccountId: account.ledgerAccountId } });
  const net = sum(lines.map((l) => l.debit.minus(l.credit)));
  return (account.kind === "credit_card" || account.kind === "loan" ? net.negated() : net).toFixed(2);
}

/** Net total of all accounts of a type, in its normal direction. */
async function totalOf(type: AccountType) {
  const lines = await testDb.journalEntryLine.findMany({ where: { ledgerAccount: { type } } });
  const net = sum(lines.map((l) => l.debit.minus(l.credit)));
  return (type === "ASSET" || type === "EXPENSE" ? net : net.negated()).toFixed(2);
}

/** Owner contributions minus distributions (the owner's equity movements). */
async function ownerEquity() {
  const lines = await testDb.journalEntryLine.findMany({
    where: { ledgerAccount: { systemKey: { in: ["owner_contributions", "owner_distributions"] } } },
  });
  return sum(lines.map((l) => l.credit.minus(l.debit))).toFixed(2);
}

describe("recordManualTransaction (PRD 12.1)", () => {
  it("transfer moves money with no income or expense", async () => {
    await record({ type: "transfer", amount: "1500", fromBankAccountId: checking.id, toBankAccountId: savings.id });
    expect([await balance(checking), await balance(savings)]).toEqual(["3500.00", "1500.00"]);
    expect([await totalOf("INCOME"), await totalOf("EXPENSE")]).toEqual(["0.00", "0.00"]);
  });

  it("loan received increases the liability, not income", async () => {
    await record({ type: "loan_received", amount: "20000", fromBankAccountId: loan.id, toBankAccountId: checking.id });
    expect([await balance(checking), await balance(loan)]).toEqual(["25000.00", "20000.00"]);
    expect(await totalOf("INCOME")).toBe("0.00");
  });

  it("loan payment reduces the liability by principal; only interest is an expense", async () => {
    await record({ type: "loan_received", amount: "20000", fromBankAccountId: loan.id, toBankAccountId: checking.id });
    await record({ type: "loan_payment", amount: "600", interest: "85.40", fromBankAccountId: checking.id, toBankAccountId: loan.id });
    expect([await balance(checking), await balance(loan)]).toEqual(["24400.00", "19485.40"]);
    expect(await totalOf("EXPENSE")).toBe("85.40");
  });

  it("owner contribution increases equity, not income", async () => {
    await record({ type: "owner_contribution", amount: "3000", toBankAccountId: checking.id });
    expect(await balance(checking)).toBe("8000.00");
    expect(await ownerEquity()).toBe("3000.00");
    expect(await totalOf("INCOME")).toBe("0.00");
  });

  it("owner withdrawal decreases equity, not an expense", async () => {
    await record({ type: "owner_distribution", amount: "1000", fromBankAccountId: checking.id });
    expect(await balance(checking)).toBe("4000.00");
    expect(await ownerEquity()).toBe("-1000.00");
    expect(await totalOf("EXPENSE")).toBe("0.00");
  });

  it("credit card payment reduces the card balance with no second expense", async () => {
    await record({ type: "card_payment", amount: "1200", fromBankAccountId: checking.id, toBankAccountId: card.id });
    expect([await balance(checking), await balance(card)]).toEqual(["3800.00", "0.00"]);
    expect(await totalOf("EXPENSE")).toBe("0.00");
  });

  it("other income is income", async () => {
    await record({ type: "other_income", amount: "45.10", toBankAccountId: checking.id });
    expect(await totalOf("INCOME")).toBe("45.10");
  });

  it("keeps Assets = Liabilities + Equity + current profit after a mix", async () => {
    await record({ type: "loan_received", amount: "20000", fromBankAccountId: loan.id, toBankAccountId: checking.id });
    await record({ type: "loan_payment", amount: "600", interest: "85.40", fromBankAccountId: checking.id, toBankAccountId: loan.id });
    await record({ type: "owner_distribution", amount: "1000", fromBankAccountId: checking.id });
    await record({ type: "other_income", amount: "45.10", toBankAccountId: checking.id });
    await record({ type: "card_payment", amount: "700", fromBankAccountId: checking.id, toBankAccountId: card.id });

    const assets = money(await totalOf("ASSET"));
    const right = money(await totalOf("LIABILITY"))
      .plus(await totalOf("EQUITY"))
      .plus(await totalOf("INCOME"))
      .minus(await totalOf("EXPENSE"));
    expect(assets.toFixed(2)).toBe(right.toFixed(2));
  });

  it("saves nothing when the accounts do not fit the type", async () => {
    await expect(record({ type: "card_payment", amount: "50", fromBankAccountId: checking.id, toBankAccountId: loan.id })).rejects.toThrow(/credit card/);
    expect(await testDb.manualTransaction.count()).toBe(0);
  });

  it("rejects interest above the amount at the database", async () => {
    await expect(
      record({ type: "loan_payment", amount: "50", interest: "60", fromBankAccountId: checking.id, toBankAccountId: loan.id }),
    ).rejects.toThrow(/manual_transactions_amount_check/);
    expect(await testDb.manualTransaction.count()).toBe(0);
  });
});

describe("voidManualTransaction", () => {
  it("reverses the entry, keeps the record, and restores balances", async () => {
    const txn = await record({ type: "transfer", amount: "1500", fromBankAccountId: checking.id, toBankAccountId: savings.id });
    await voidManualTransaction(testDb, txn.id, new Date("2026-02-20"), "wrong account", userId);

    const saved = await testDb.manualTransaction.findUniqueOrThrow({ where: { id: txn.id } });
    expect(saved.voidReason).toBe("wrong account");
    expect(saved.voidedAt).not.toBeNull();
    expect([await balance(checking), await balance(savings)]).toEqual(["5000.00", "0.00"]);
    await expect(voidManualTransaction(testDb, txn.id, new Date("2026-02-21"), "again", userId)).rejects.toThrow(/already void/);
  });
});

describe("attribution and audit", () => {
  it("records who posted the entry and audits the creation", async () => {
    const txn = await record({ type: "transfer", amount: "1500", fromBankAccountId: checking.id, toBankAccountId: savings.id });
    const entry = await testDb.journalEntry.findFirstOrThrow({ where: { sourceId: txn.id } });
    expect(entry.createdById).toBe(userId);

    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordType: "manual_transaction", recordId: txn.id } });
    expect([log.userId, log.action]).toEqual([userId, "create"]);
    expect(log.after).toMatchObject({ type: "transfer", amount: "1500" });
  });

  it("audits a void with its reason and attributes the reversal", async () => {
    const txn = await record({ type: "transfer", amount: "1500", fromBankAccountId: checking.id, toBankAccountId: savings.id });
    await voidManualTransaction(testDb, txn.id, new Date("2026-02-20"), "wrong account", userId);

    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordId: txn.id, action: "void" } });
    expect(log.reason).toBe("wrong account");
    expect(log.before).toMatchObject({ voidedAt: null });
    expect(log.after).toMatchObject({ voidReason: "wrong account" });

    const reversal = await testDb.journalEntry.findFirstOrThrow({ where: { sourceId: txn.id, reversesId: { not: null } } });
    expect(reversal.createdById).toBe(userId);
  });

  it("audits bank account creation", async () => {
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordType: "bank_account", recordId: checking.id } });
    expect(log.action).toBe("create");
    expect(log.after).toMatchObject({ name: "Checking", openingBalance: "5000" });
  });
});

describe("for the forms", () => {
  it("parses the form: fields a type does not show may be missing; interest cannot exceed the payment", () => {
    const parsed = manualTransactionSchema.parse({ type: "owner_contribution", txnDate: "2026-02-15", amount: "1000", toBankAccountId: checking.id });
    expect([parsed.amount.toFixed(2), parsed.interestAmount?.toFixed(2), parsed.fromBankAccountId, parsed.memo]).toEqual(["1000.00", "0.00", undefined, undefined]);
    const tooMuch = manualTransactionSchema.safeParse({ type: "loan_payment", txnDate: "2026-02-15", amount: "100", interestAmount: "100.01", fromBankAccountId: checking.id, toBankAccountId: loan.id });
    expect(tooMuch.success ? [] : tooMuch.error.issues.map((i) => [i.path.join("."), i.message])).toEqual([["interestAmount", "Interest cannot be more than the payment."]]);
  });

  it("names the type in plain words and refuses an inactive account", async () => {
    await expect(record({ type: "card_payment", amount: "50", fromBankAccountId: checking.id, toBankAccountId: loan.id })).rejects.toThrow(
      'A credit card payment needs a credit card as its "to" account.',
    );
    await setBankAccountActive(testDb, savings.id, false, userId);
    await expect(record({ type: "transfer", amount: "50", fromBankAccountId: checking.id, toBankAccountId: savings.id })).rejects.toThrow("Savings is inactive; reactivate it first.");
  });

  it("voids once when voided twice at the same time, with a clear message for the other", async () => {
    for (let round = 0; round < 5; round++) {
      const txn = await record({ type: "transfer", amount: "10", fromBankAccountId: checking.id, toBankAccountId: savings.id });
      const results = await Promise.allSettled(Array.from({ length: 3 }, () => voidManualTransaction(testDb, txn.id, new Date("2026-02-20"), "twice", userId)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.flatMap((r) => (r.status === "rejected" ? [String(r.reason.message)] : []))).toEqual(["This transaction is already void.", "This transaction is already void."]);
    }
  });

  it("lists by date and type, labels the entry, and links it from the account history", async () => {
    const draw = await record({ type: "owner_distribution", amount: "200", fromBankAccountId: checking.id });
    await record({ type: "transfer", amount: "50", fromBankAccountId: checking.id, toBankAccountId: savings.id });
    expect((await listManualTransactions(testDb, { type: "owner_distribution" })).map((t) => t.id)).toEqual([draw.id]);
    expect(await listManualTransactions(testDb, { from: new Date("2026-03-01") })).toEqual([]);
    const { rows } = await accountHistory(testDb, checking.id);
    expect(rows.slice(1).map((r) => [r.memo, r.href])).toEqual([
      ["Owner draw", `/transactions/${draw.id}`],
      ["Transfer between accounts", expect.stringMatching(/^\/transactions\//)],
    ]);
  });
});
