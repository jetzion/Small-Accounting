import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { BankAccountError, createBankAccount, setBankAccountActive, updateBankAccount } from "@/modules/banking/accounts";
import { accountBalances, accountHistory } from "@/modules/banking/history";
import { balanceSheet } from "@/modules/reporting/reports";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { createCustomer, customerSchema, listCustomers } from "@/modules/sales/customers";
import { createDraft, invoiceSchema, sendInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment } from "@/modules/sales/payments";
import { getSettings, SettingsError, settingsSchema, updateSettings } from "@/modules/settings/settings";
import { createVendor, listVendors, vendorSchema } from "@/modules/purchases/vendors";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let invoiceId: string;
let expenseId: string;

const d = (iso: string) => new Date(iso);
const blank = { contactName: "", email: "", phone: "", taxId: "", termsDays: "", notes: "" };

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("1000"), openingBalanceDate: d("2026-01-01") }, userId);
  visa = await createBankAccount(testDb, { name: "Visa", kind: "credit_card", openingBalance: money("300"), openingBalanceDate: d("2026-01-01") }, userId);

  const customer = await createCustomer(testDb, customerSchema.parse({ ...blank, type: "company", name: "Acme", billingAddress: "" }), userId);
  const draft = await createDraft(
    testDb,
    invoiceSchema.parse({ customerId: customer.id, invoiceDate: "2026-02-01", dueDate: "2026-03-01", description: "", discount: "", notes: "", items: [{ description: "Work", quantity: "1", unitPrice: "500" }] }),
    userId,
  );
  invoiceId = (await sendInvoice(testDb, draft.id, userId)).id;
  await recordCustomerPayment(testDb, invoiceId, paymentSchema.parse({ paymentDate: "2026-02-10", amount: "500", method: "check", bankAccountId: checking.id, reference: "", notes: "" }), userId);

  const opex = await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } });
  const supplies = await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId: opex.id }), userId);
  const expense = (amount: string, date: string, bankAccountId: string) =>
    createExpense(testDb, expenseSchema.parse({ expenseDate: date, vendorId: "", description: "Paper", categoryId: supplies.id, amount, method: "card", bankAccountId, reference: "", notes: "" }), true, userId);
  expenseId = (await expense("120", "2026-03-05", checking.id)).id;
  await expense("80", "2026-03-06", visa.id);
});

afterAll(() => testDb.$disconnect());

describe("balances", () => {
  it("show money held for bank accounts and the amount owed for cards, as of a date", async () => {
    const at = async (iso: string) => Object.fromEntries((await accountBalances(testDb, d(iso))).map((a) => [a.name, a.balance.toFixed(2)]));
    expect(await at("2026-12-31")).toEqual({ Checking: "1380.00", Visa: "380.00" });
    expect(await at("2026-02-28")).toEqual({ Checking: "1500.00", Visa: "300.00" });
  });
});

describe("history", () => {
  it("lists entries oldest first with a running balance and links to their records", async () => {
    const { rows, closing } = await accountHistory(testDb, checking.id);
    expect(rows.map((r) => [r.date.toISOString().slice(0, 10), r.amount.toFixed(2), r.balance.toFixed(2), r.href])).toEqual([
      ["2026-01-01", "1000.00", "1000.00", null],
      ["2026-02-10", "500.00", "1500.00", `/invoices/${invoiceId}`],
      ["2026-03-05", "-120.00", "1380.00", `/expenses/${expenseId}`],
    ]);
    expect(closing.toFixed(2)).toBe("1380.00");
  });

  it("starts a date range from the balance before it", async () => {
    const { opening, rows } = await accountHistory(testDb, checking.id, { from: d("2026-02-15"), to: d("2026-12-31") });
    expect([opening.toFixed(2), rows.map((r) => r.balance.toFixed(2))]).toEqual(["1500.00", ["1380.00"]]);
  });

  it("for a card, charges raise the amount owed", async () => {
    const { rows } = await accountHistory(testDb, visa.id);
    expect(rows.map((r) => [r.amount.toFixed(2), r.balance.toFixed(2)])).toEqual([["300.00", "300.00"], ["80.00", "380.00"]]);
  });
});

describe("managing accounts", () => {
  it("renames the account and its ledger account, and audits it", async () => {
    await updateBankAccount(testDb, checking.id, { name: "Operating checking", institution: "Chase", description: null }, userId);
    const ledger = await testDb.ledgerAccount.findUniqueOrThrow({ where: { id: checking.ledgerAccountId } });
    expect(ledger.name).toBe("Operating checking");
    expect(await testDb.auditLog.count({ where: { recordType: "bank_account", action: "update" } })).toBe(1);
  });

  it("deactivates an account, but not the default deposit account; settings refuse an inactive or card default", async () => {
    const settings = (defaultBankAccountId: string) =>
      settingsSchema.parse({ legalName: "Biz", dbaName: "", address: "", phone: "", email: "", website: "", taxId: "", invoicePrefix: "INV", defaultTermsDays: "30", defaultBankAccountId, paymentInstructions: "", invoiceFooter: "" });
    await updateSettings(testDb, settings(checking.id), userId);
    await expect(setBankAccountActive(testDb, checking.id, false, userId)).rejects.toThrow(BankAccountError);
    await expect(updateSettings(testDb, settings(visa.id), userId)).rejects.toThrow(SettingsError);

    await updateSettings(testDb, settings(""), userId);
    await setBankAccountActive(testDb, checking.id, false, userId);
    await expect(updateSettings(testDb, settings(checking.id), userId)).rejects.toThrow("Choose an active bank or cash account.");
    expect((await getSettings(testDb)).defaultBankAccountId).toBeNull();
    await setBankAccountActive(testDb, checking.id, true, userId);
  });
});

describe("search", () => {
  it("finds customers and vendors by name, contact, email, or phone, ignoring case", async () => {
    await createCustomer(testDb, customerSchema.parse({ ...blank, type: "individual", name: "Jane Roe", email: "jane@roe.example", billingAddress: "" }), userId);
    await createVendor(testDb, vendorSchema.parse({ ...blank, name: "Staples", contactName: "Sam Lee", phone: "555-0100", address: "" }), userId);
    const names = (list: { name: string }[]) => list.map((x) => x.name);
    expect(names(await listCustomers(testDb, { q: "ROE.EX" }))).toEqual(["Jane Roe"]);
    expect(names(await listCustomers(testDb, { q: "acm" }))).toEqual(["Acme"]);
    expect(names(await listVendors(testDb, { q: "sam" }))).toEqual(["Staples"]);
    expect(names(await listVendors(testDb, { q: "0100" }))).toEqual(["Staples"]);
    expect(await listVendors(testDb, { q: "nobody" })).toEqual([]);
  });
});

describe("balance sheet groups", () => {
  it("puts an 'other' money account under other assets and a loan under loans", async () => {
    await createBankAccount(testDb, { name: "Deposit held", kind: "other", openingBalance: money("50"), openingBalanceDate: d("2026-01-01") }, userId);
    await createBankAccount(testDb, { name: "SBA loan", kind: "loan", openingBalance: money("200"), openingBalanceDate: d("2026-01-01") }, userId);
    const bs = await balanceSheet(testDb, d("2026-12-31"));
    expect([...bs.assets, ...bs.liabilities].map((r) => `${r.name}: ${r.group}`)).toEqual([
      "Checking: cash",
      "Deposit held: other_assets",
      "Visa: credit_cards",
      "SBA loan: loans_other",
    ]);
  });
});
