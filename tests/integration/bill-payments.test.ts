import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { LedgerError } from "@/modules/accounting/engine";
import { amountPaid } from "@/modules/accounting/paid";
import { createBankAccount } from "@/modules/banking/accounts";
import { billStatus } from "@/modules/purchases/bill-math";
import {
  billPaymentSchema,
  billVoidSchema,
  recordBillPayment,
  recordVendorRefund,
  vendorRefundSchema,
  voidBill,
  voidBillPayment,
  voidVendorRefund,
} from "@/modules/purchases/bill-payments";
import { billSchema, BillError, createDraftBill, openBill } from "@/modules/purchases/bills";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { balanceSheet, profitAndLoss } from "@/modules/reporting/reports";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let loan: BankAccount;
let billId: string;

const d = (iso: string) => new Date(iso);
const payment = (amount: string, date = "2026-03-10", bankAccountId = checking.id) =>
  billPaymentSchema.parse({ paymentDate: date, amount, method: "check", bankAccountId, reference: "", notes: "" });
const refund = (amount: string, date = "2026-03-20") =>
  vendorRefundSchema.parse({ refundDate: date, amount, bankAccountId: checking.id, reason: "Returned printer" });
const voiding = (date = "2026-03-25") => billVoidSchema.parse({ date, reason: "Entered twice" });
const pay = (amount: string, date?: string, id = billId) => recordBillPayment(testDb, id, payment(amount, date), userId);

/** Q1 expenses by account code, and the bill's balance and status on 2026-03-31. */
async function snapshot() {
  const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
  const bill = await testDb.vendorBill.findUniqueOrThrow({ where: { id: billId }, include: { payments: { include: { refunds: true } } } });
  const paid = amountPaid(bill);
  return {
    expenses: Object.fromEntries(pl.expenses.map((e) => [e.code, e.amount.toFixed(2)])),
    balance: bill.total.minus(paid).toFixed(2),
    status: billStatus(bill, paid, d("2026-03-31")),
  };
}

/** A $300 bill: $200 Supplies (6000 Operating Expenses) + $100 Printer (6300 Equipment Expense), opened. */
async function openBill300(billNumber = "") {
  const vendor = await testDb.vendor.findFirstOrThrow();
  const categories = await testDb.expenseCategory.findMany({ orderBy: { name: "asc" } });
  const [equipment, supplies] = categories;
  const bill = await createDraftBill(
    testDb,
    billSchema.parse({
      vendorId: vendor.id,
      billNumber,
      billDate: "2026-03-01",
      dueDate: "2026-03-31",
      description: "",
      notes: "",
      items: [
        { description: "Paper", categoryId: supplies.id, amount: "200" },
        { description: "Printer", categoryId: equipment.id, amount: "100" },
      ],
    }),
    userId,
  );
  await openBill(testDb, bill.id, userId);
  return bill.id;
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
  await createVendor(testDb, vendorSchema.parse({ name: "Office Depot", contactName: "", email: "", phone: "", address: "", taxId: "", termsDays: "", notes: "" }), userId);
  const account = async (code: string) => (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code } })).id;
  await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId: await account("6000") }), userId);
  await createCategory(testDb, categorySchema.parse({ name: "Equipment", parentId: "", description: "", ledgerAccountId: await account("6300") }), userId);
  billId = await openBill300("OD-1001");
});

afterAll(() => testDb.$disconnect());

describe("Phase 2 acceptance: a bill paid in parts", () => {
  it("recognizes expense only as it is paid, split across the lines, exact once fully paid", async () => {
    expect(await snapshot()).toEqual({ expenses: {}, balance: "300.00", status: "open" });
    await pay("100");
    expect(await snapshot()).toEqual({ expenses: { "6000": "66.67", "6300": "33.33" }, balance: "200.00", status: "partially_paid" });
    await pay("100", "2026-03-12");
    await pay("100", "2026-03-14");
    expect(await snapshot()).toEqual({ expenses: { "6000": "200.00", "6300": "100.00" }, balance: "0.00", status: "paid" });

    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.assets.map((a) => `${a.name} ${a.amount.toFixed(2)}`)).toEqual(["Checking -300.00"]);
    expect(bs.totalAssets.toFixed(2)).toBe(bs.totalLiabilities.plus(bs.totalEquity).toFixed(2));
  });

  it("paying by credit card records the expense and the card balance owed", async () => {
    await recordBillPayment(testDb, billId, payment("300", "2026-03-10", visa.id), userId);
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.liabilities.map((l) => `${l.name} ${l.amount.toFixed(2)}`)).toEqual(["Visa 300.00"]);
    expect((await snapshot()).expenses).toEqual({ "6000": "200.00", "6300": "100.00" });
  });
});

describe("paid by owner", () => {
  it("records the expense as an owner contribution with no bank balance change; voiding reverses both", async () => {
    const paid = await recordBillPayment(testDb, billId, payment("150", "2026-03-10", "owner"), userId);
    expect(paid.bankAccountId).toBeNull();
    expect(await snapshot()).toEqual({ expenses: { "6000": "100.00", "6300": "50.00" }, balance: "150.00", status: "partially_paid" });
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.equity.map((e) => `${e.name} ${e.amount.toFixed(2)}`)).toEqual(["Owner Contributions 150.00"]);
    expect(bs.assets.every((a) => a.amount.isZero()) && bs.liabilities.every((l) => l.amount.isZero())).toBe(true);
    expect(bs.totalAssets.equals(bs.totalLiabilities.plus(bs.totalEquity))).toBe(true);

    await voidBillPayment(testDb, paid.id, voiding(), userId);
    expect(await snapshot()).toEqual({ expenses: {}, balance: "300.00", status: "open" });
  });
});

describe("payment rules", () => {
  it("refuses more than the balance, a draft or void bill, and a loan account", async () => {
    await pay("100");
    await expect(pay("200.01")).rejects.toThrow("The payment is more than the balance of 200.00.");
    await expect(recordBillPayment(testDb, billId, payment("10", "2026-03-10", loan.id), userId)).rejects.toThrow(
      "Choose an active bank, cash, or credit card account.",
    );
    const draftId = (await testDb.vendorBill.create({ data: { vendorId: (await testDb.vendor.findFirstOrThrow()).id, billDate: d("2026-03-01"), dueDate: d("2026-03-01"), total: 10 } })).id;
    await expect(pay("10", undefined, draftId)).rejects.toThrow("Payments can only be recorded on open bills.");
    expect(await testDb.vendorPayment.count()).toBe(1);
  });

  it("never overpays when payments arrive at the same time", async () => {
    for (let round = 0; round < 5; round++) {
      const id = await openBill300(`R-${round}`);
      const results = await Promise.allSettled(Array.from({ length: 4 }, () => pay("100", undefined, id)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    }
  });

  it("rejects a payment in a closed period and leaves no payment behind", async () => {
    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-31") }, update: { booksClosedThrough: d("2026-03-31") } });
    await expect(pay("100")).rejects.toThrow(LedgerError);
    expect(await testDb.vendorPayment.count()).toBe(0);
  });
});

describe("vendor refunds", () => {
  it("reduce the expense and reopen the balance; limited to what is left on the payment", async () => {
    const p = await pay("300");
    await recordVendorRefund(testDb, p.id, refund("100"), userId);
    expect(await snapshot()).toEqual({ expenses: { "6000": "133.33", "6300": "66.67" }, balance: "100.00", status: "partially_paid" });
    await expect(recordVendorRefund(testDb, p.id, refund("200.01"), userId)).rejects.toThrow("The refund is more than the 200.00 left on this payment.");
    await expect(recordVendorRefund(testDb, p.id, refund("10", "2026-03-09"), userId)).rejects.toThrow("The refund date is before the payment date.");
    // Paying the rest brings each account back to its lines exactly.
    await pay("100", "2026-03-22");
    expect((await snapshot()).expenses).toEqual({ "6000": "200.00", "6300": "100.00" });
  });

  it("voiding a refund is refused if the bill would be overpaid", async () => {
    const p = await pay("300");
    const r = await recordVendorRefund(testDb, p.id, refund("100"), userId);
    const later = await pay("100", "2026-03-22");
    await expect(voidVendorRefund(testDb, r.id, voiding(), userId)).rejects.toThrow(/would make the bill overpaid/);
    await voidBillPayment(testDb, later.id, voiding(), userId);
    await voidVendorRefund(testDb, r.id, voiding(), userId);
    expect(await snapshot()).toEqual({ expenses: { "6000": "200.00", "6300": "100.00" }, balance: "0.00", status: "paid" });
  });
});

describe("voids", () => {
  it("voiding a payment reverses its expense on the void date and keeps the record", async () => {
    const p = await pay("100");
    await voidBillPayment(testDb, p.id, voiding("2026-04-02"), userId);
    expect((await snapshot()).expenses).toEqual({ "6000": "66.67", "6300": "33.33" });
    const april = await profitAndLoss(testDb, d("2026-04-01"), d("2026-04-30"));
    expect(april.totalExpenses.toFixed(2)).toBe("-100.00");
    expect((await snapshot()).balance).toBe("300.00");
    await expect(voidBillPayment(testDb, p.id, voiding(), userId)).rejects.toThrow("This payment is already void.");
  });

  it("requires a payment's refunds to be voided first", async () => {
    const p = await pay("100");
    await recordVendorRefund(testDb, p.id, refund("50"), userId);
    await expect(voidBillPayment(testDb, p.id, voiding(), userId)).rejects.toThrow("Void this payment's refunds first.");
  });

  it("voids a bill only when nothing is paid on it", async () => {
    const p = await pay("100");
    await expect(voidBill(testDb, billId, "Duplicate", userId)).rejects.toThrow(BillError);
    await voidBillPayment(testDb, p.id, voiding(), userId);
    const voided = await voidBill(testDb, billId, "Duplicate", userId);
    expect([voided.status, voided.voidReason]).toEqual(["void", "Duplicate"]);
    await expect(voidBill(testDb, billId, "Again", userId)).rejects.toThrow("Only open bills can be voided");
  });

  it("audits each payment, refund, and void", async () => {
    const p = await pay("100");
    const r = await recordVendorRefund(testDb, p.id, refund("50"), userId);
    await voidVendorRefund(testDb, r.id, voiding(), userId);
    const logs = await testDb.auditLog.findMany({ where: { recordType: { in: ["vendor_payment", "vendor_refund"] } }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => `${l.action} ${l.recordType}`)).toEqual(["create vendor_payment", "create vendor_refund", "void vendor_refund"]);
  });
});
