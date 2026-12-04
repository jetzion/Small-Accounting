import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { LedgerError } from "@/modules/accounting/engine";
import { createBankAccount } from "@/modules/banking/accounts";
import { categorySchema, createCategory, setCategoryActive } from "@/modules/purchases/categories";
import {
  correctPostedExpense,
  createExpense,
  deleteDraftExpense,
  deletePostedExpense,
  duplicateExpense,
  ExpenseError,
  expenseSchema,
  expenseVoidSchema,
  listExpenses,
  possibleDuplicates,
  postExpense,
  updateDraftExpense,
  voidExpense,
} from "@/modules/purchases/expenses";
import { uploadReceipt } from "@/modules/receipts/receipts";
import { vendorRefundSchema } from "@/modules/purchases/bill-payments";
import { recordExpenseRefund } from "@/modules/purchases/expense-refunds";
import { memoryStore } from "../memory-store";
import { createVendor, setVendorArchived, vendorSchema } from "@/modules/purchases/vendors";
import { balanceSheet, profitAndLoss } from "@/modules/reporting/reports";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let loan: BankAccount;
let vendorId: string;
let travelId: string;
let airfareId: string;
let suppliesId: string;

const d = (iso: string) => new Date(iso);
const input = (over: Record<string, string> = {}) =>
  expenseSchema.parse({
    expenseDate: "2026-03-05",
    vendorId,
    description: "Printer paper",
    categoryId: suppliesId,
    amount: "120.50",
    method: "card",
    bankAccountId: checking.id,
    reference: "",
    notes: "",
    ...over,
  });
const voiding = (date = "2026-03-20") => expenseVoidSchema.parse({ date, reason: "Entered twice" });

/** Q1 2026 expenses by account code. */
async function expensesByCode() {
  const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
  return Object.fromEntries(pl.expenses.map((e) => [e.code, e.amount.toFixed(2)]));
}

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const open = (name: string, kind: BankAccount["kind"]) =>
    createBankAccount(testDb, { name, kind, openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId);
  checking = await open("Checking", "checking");
  visa = await open("Visa", "credit_card");
  loan = await open("Truck loan", "loan");
  vendorId = (await createVendor(testDb, vendorSchema.parse({ name: "Office Depot", contactName: "", email: "", phone: "", address: "", taxId: "", termsDays: "", notes: "" }), userId)).id;
  const account = async (code: string) => (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code } })).id;
  const category = async (name: string, code: string, parentId = "") =>
    (await createCategory(testDb, categorySchema.parse({ name, parentId, description: "", ledgerAccountId: await account(code) }), userId)).id;
  suppliesId = await category("Supplies", "6000");
  travelId = await category("Travel", "6300");
  airfareId = await category("Airfare", "6300", travelId);
});

afterAll(() => testDb.$disconnect());

describe("posting", () => {
  it("a draft posts nothing; posting debits the category's account and credits the paying account on the expense date", async () => {
    const draft = await createExpense(testDb, input(), false, userId);
    expect([draft.status, draft.postedAt]).toEqual(["draft", null]);
    expect(await testDb.journalEntry.count()).toBe(0);

    const posted = await postExpense(testDb, draft.id, userId);
    expect(posted.status).toBe("posted");
    expect(await expensesByCode()).toEqual({ "6000": "120.50" });
    const entry = await testDb.journalEntry.findFirstOrThrow({ where: { sourceType: "expense", sourceId: draft.id } });
    expect(entry.date.toISOString().slice(0, 10)).toBe("2026-03-05");
    await expect(postExpense(testDb, draft.id, userId)).rejects.toThrow("already posted");
  });

  it("paid by credit card: the card balance owed goes up", async () => {
    await createExpense(testDb, input({ bankAccountId: visa.id, amount: "80" }), true, userId);
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.liabilities.map((l) => `${l.name} ${l.amount.toFixed(2)}`)).toEqual(["Visa 80.00"]);
  });

  it("paid by owner: the expense is an owner contribution, no bank balance moves, and voiding reverses both", async () => {
    const paid = await createExpense(testDb, input({ bankAccountId: "owner", amount: "75" }), true, userId);
    expect(paid.bankAccountId).toBeNull();
    expect(await expensesByCode()).toEqual({ "6000": "75.00" });
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.equity.map((e) => `${e.name} ${e.amount.toFixed(2)}`)).toEqual(["Owner Contributions 75.00"]);
    expect(bs.assets.every((a) => a.amount.isZero())).toBe(true);
    expect(bs.totalAssets.equals(bs.totalLiabilities.plus(bs.totalEquity))).toBe(true);

    await voidExpense(testDb, paid.id, voiding(), userId);
    expect(await expensesByCode()).toEqual({});
    const after = await balanceSheet(testDb, d("2026-03-31"));
    expect(after.equity.every((e) => e.amount.isZero())).toBe(true);

    // The list filter finds owner-paid expenses only.
    await createExpense(testDb, input(), true, userId);
    expect((await listExpenses(testDb, { bankAccountId: null })).map((e) => e.id)).toEqual([paid.id]);
  });

  it("refuses a loan account, an inactive category, an archived vendor; in a closed period nothing is saved", async () => {
    await expect(createExpense(testDb, input({ bankAccountId: loan.id }), true, userId)).rejects.toThrow("Choose an active bank, cash, or credit card account.");
    await setCategoryActive(testDb, suppliesId, false, userId);
    await expect(createExpense(testDb, input(), false, userId)).rejects.toThrow("Choose an active category.");
    await setCategoryActive(testDb, suppliesId, true, userId);
    await setVendorArchived(testDb, vendorId, true, userId);
    await expect(createExpense(testDb, input(), false, userId)).rejects.toThrow("Choose an active vendor.");
    await setVendorArchived(testDb, vendorId, false, userId);

    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-31") }, update: { booksClosedThrough: d("2026-03-31") } });
    await expect(createExpense(testDb, input(), true, userId)).rejects.toThrow(LedgerError);
    expect(await testDb.expense.count()).toBe(0);
  });

  it("posts once when posted twice at the same time, telling the others it is already posted", async () => {
    for (let round = 0; round < 5; round++) {
      const draft = await createExpense(testDb, input(), false, userId);
      const results = await Promise.allSettled(Array.from({ length: 4 }, () => postExpense(testDb, draft.id, userId)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      // The others get a clear message, not a database error.
      expect(results.flatMap((r) => (r.status === "rejected" ? [r.reason] : [])).every((e) => e instanceof ExpenseError)).toBe(true);
    }
    expect(await testDb.journalEntry.count()).toBe(5);
  });
});

describe("drafts", () => {
  it("edit and delete only drafts", async () => {
    const draft = await createExpense(testDb, input(), false, userId);
    const edited = await updateDraftExpense(testDb, draft.id, input({ amount: "99", description: "Toner" }), true, userId);
    expect([edited.status, edited.amount.toFixed(2), edited.description]).toEqual(["posted", "99.00", "Toner"]);
    await expect(updateDraftExpense(testDb, draft.id, input(), false, userId)).rejects.toThrow("Only draft expenses can be edited.");
    await expect(deleteDraftExpense(testDb, draft.id, userId)).rejects.toThrow(ExpenseError);

    const other = await createExpense(testDb, input(), false, userId);
    await deleteDraftExpense(testDb, other.id, userId);
    expect(await testDb.expense.count()).toBe(1);
  });

  it("deleting a draft keeps its receipt, unattached", async () => {
    const draft = await createExpense(testDb, input(), false, userId);
    const { receipt } = await uploadReceipt(testDb, memoryStore(), { name: "r.pdf", bytes: new TextEncoder().encode("%PDF-1.7") }, userId);
    await testDb.receipt.update({ where: { id: receipt.id }, data: { expenseId: draft.id } });

    await deleteDraftExpense(testDb, draft.id, userId);
    expect(await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).toMatchObject({ expenseId: null });
  });

  it("duplicate copies into a new draft dated today", async () => {
    const posted = await createExpense(testDb, input({ reference: "R-1" }), true, userId);
    const copy = await duplicateExpense(testDb, posted.id, d("2026-04-01"), userId);
    expect([copy.status, copy.expenseDate.toISOString().slice(0, 10), copy.description, copy.amount.toFixed(2), copy.reference]).toEqual([
      "draft", "2026-04-01", "Printer paper", "120.50", "R-1",
    ]);
  });
});

describe("voids", () => {
  it("reverse the entry on the void date and keep the record", async () => {
    const posted = await createExpense(testDb, input(), true, userId);
    await voidExpense(testDb, posted.id, voiding("2026-04-02"), userId);
    expect(await expensesByCode()).toEqual({ "6000": "120.50" });
    const april = await profitAndLoss(testDb, d("2026-04-01"), d("2026-04-30"));
    expect(april.totalExpenses.toFixed(2)).toBe("-120.50");
    const voided = await testDb.expense.findUniqueOrThrow({ where: { id: posted.id } });
    expect([voided.status, voided.voidReason]).toEqual(["void", "Entered twice"]);
    await expect(voidExpense(testDb, posted.id, voiding(), userId)).rejects.toThrow("Only posted expenses can be voided");
  });

  it("audits create, post, and void", async () => {
    const draft = await createExpense(testDb, input(), false, userId);
    await postExpense(testDb, draft.id, userId);
    await voidExpense(testDb, draft.id, voiding(), userId);
    const logs = await testDb.auditLog.findMany({ where: { recordType: "expense" }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => l.action)).toEqual(["create", "update", "void"]);
  });
});

describe("finding expenses", () => {
  it("flags possible duplicates: same vendor, date, and amount, not void", async () => {
    const first = await createExpense(testDb, input(), true, userId);
    const e = { vendorId, expenseDate: d("2026-03-05"), amount: money("120.50") };
    expect((await possibleDuplicates(testDb, e, null)).map((x) => x.id)).toEqual([first.id]);
    expect(await possibleDuplicates(testDb, e, first.id)).toEqual([]);
    expect(await possibleDuplicates(testDb, { ...e, amount: money("120.51") }, null)).toEqual([]);
    expect(await possibleDuplicates(testDb, { ...e, vendorId: null }, null)).toEqual([]);
    await voidExpense(testDb, first.id, voiding(), userId);
    expect(await possibleDuplicates(testDb, e, null)).toEqual([]);
  });

  it("filters by date, vendor, category (with subcategories), account, and text", async () => {
    await createExpense(testDb, input({ description: "Paper", expenseDate: "2026-01-10" }), false, userId);
    await createExpense(testDb, input({ description: "Flight to Denver", categoryId: airfareId, vendorId: "", reference: "UA123", bankAccountId: visa.id }), false, userId);
    await createExpense(testDb, input({ description: "Hotel", categoryId: travelId, expenseDate: "2026-03-20" }), false, userId);
    const names = async (f: Parameters<typeof listExpenses>[1]) => (await listExpenses(testDb, f)).map((x) => x.description);
    expect(await names({})).toEqual(["Hotel", "Flight to Denver", "Paper"]);
    expect(await names({ from: d("2026-03-01"), to: d("2026-03-10") })).toEqual(["Flight to Denver"]);
    expect(await names({ vendorId })).toEqual(["Hotel", "Paper"]);
    expect(await names({ categoryId: travelId })).toEqual(["Hotel", "Flight to Denver"]);
    expect(await names({ categoryId: airfareId })).toEqual(["Flight to Denver"]);
    expect(await names({ bankAccountId: visa.id })).toEqual(["Flight to Denver"]);
    expect(await names({ q: "ua1" })).toEqual(["Flight to Denver"]);
    expect(await names({ q: "paper", vendorId })).toEqual(["Paper"]);
  });
});

describe("correcting a posted expense in place", () => {
  const entriesOf = (id: string) => testDb.journalEntry.findMany({ where: { sourceType: "expense", sourceId: id }, include: { lines: true } });

  it("replaces the record and its one ledger entry with the corrected values, and keeps the old ones in the audit log", async () => {
    const posted = await createExpense(testDb, input(), true, userId);
    const fixed = await correctPostedExpense(testDb, posted.id, input({ expenseDate: "2026-03-07", amount: "99", categoryId: travelId, bankAccountId: visa.id }), userId);

    expect([fixed.status, fixed.amount.toFixed(2), fixed.categoryId]).toEqual(["posted", "99.00", travelId]);
    expect(await expensesByCode()).toEqual({ "6300": "99.00" });
    const entries = await entriesOf(posted.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].date.toISOString().slice(0, 10)).toBe("2026-03-07");
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.liabilities.map((l) => `${l.name} ${l.amount.toFixed(2)}`)).toContain("Visa 99.00");
    expect(bs.assets.find((a) => a.name === "Checking")?.amount.toFixed(2) ?? "0.00").toBe("0.00");
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordId: posted.id, reason: "Corrected" } });
    expect(JSON.stringify(log.before)).toContain("120.5");
  });

  it("refuses a draft, an expense with refunds, and an old or new date in closed books", async () => {
    const draft = await createExpense(testDb, input(), false, userId);
    await expect(correctPostedExpense(testDb, draft.id, input(), userId)).rejects.toThrow("Only posted expenses can be corrected.");

    const posted = await createExpense(testDb, input(), true, userId);
    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-05") }, update: { booksClosedThrough: d("2026-03-05") } });
    await expect(correctPostedExpense(testDb, posted.id, input({ expenseDate: "2026-03-10" }), userId)).rejects.toThrow(LedgerError);
    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: d("2026-02-28") } });
    await expect(correctPostedExpense(testDb, posted.id, input({ expenseDate: "2026-02-15" }), userId)).rejects.toThrow(LedgerError);
    expect((await entriesOf(posted.id))[0].date.toISOString().slice(0, 10)).toBe("2026-03-05");

    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: null } });
    await recordExpenseRefund(testDb, posted.id, vendorRefundSchema.parse({ refundDate: "2026-03-10", amount: "10", bankAccountId: checking.id, reason: "Overcharged" }), userId);
    await expect(correctPostedExpense(testDb, posted.id, input({ amount: "100" }), userId)).rejects.toThrow("This expense has refunds");
  });
});

describe("deleting a posted expense", () => {
  const admin = () => ({ id: userId, role: "admin" });

  it("removes a posted expense and its entry, keeping its receipt detached and a copy in the audit log", async () => {
    const store = memoryStore();
    const posted = await createExpense(testDb, input(), true, userId);
    const { receipt } = await uploadReceipt(testDb, store, { name: "paper.pdf", bytes: new TextEncoder().encode("%PDF-1.7 paper"), attachTo: { expenseId: posted.id } }, userId);

    await deletePostedExpense(testDb, posted.id, admin());

    expect(await testDb.expense.count()).toBe(0);
    expect(await testDb.journalEntry.count({ where: { sourceType: "expense" } })).toBe(0);
    expect(await expensesByCode()).toEqual({});
    expect((await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).expenseId).toBeNull();
    const log = await testDb.auditLog.findFirstOrThrow({ where: { action: "delete", recordType: "expense", recordId: posted.id } });
    expect(log.reason).toBe("Entered by mistake");
  });

  it("removes a voided expense with its entry and reversal", async () => {
    const posted = await createExpense(testDb, input(), true, userId);
    await voidExpense(testDb, posted.id, voiding(), userId);
    await deletePostedExpense(testDb, posted.id, admin());
    expect(await testDb.journalEntry.count({ where: { sourceType: "expense" } })).toBe(0);
  });

  it("refuses non-administrators, drafts, refunds, and closed books", async () => {
    const posted = await createExpense(testDb, input(), true, userId);
    await expect(deletePostedExpense(testDb, posted.id, { id: userId, role: "user" })).rejects.toThrow("Only an administrator");
    const draft = await createExpense(testDb, input(), false, userId);
    await expect(deletePostedExpense(testDb, draft.id, admin())).rejects.toThrow("This is a draft");

    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-31") }, update: { booksClosedThrough: d("2026-03-31") } });
    await expect(deletePostedExpense(testDb, posted.id, admin())).rejects.toThrow(LedgerError);
    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: null } });

    await recordExpenseRefund(testDb, posted.id, vendorRefundSchema.parse({ refundDate: "2026-03-10", amount: "10", bankAccountId: checking.id, reason: "Overcharged" }), userId);
    await expect(deletePostedExpense(testDb, posted.id, admin())).rejects.toThrow("has refunds");
    expect(await testDb.expense.count()).toBe(2);
  });
});
