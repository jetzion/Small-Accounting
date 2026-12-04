import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { LedgerError } from "@/modules/accounting/engine";
import { createBankAccount } from "@/modules/banking/accounts";
import { balanceSheet, profitAndLoss } from "@/modules/reporting/reports";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { amountPaid } from "@/modules/accounting/paid";
import { invoiceStatus } from "@/modules/sales/invoice-math";
import { createDraft, InvoiceError, invoiceSchema, sendInvoice, voidInvoice } from "@/modules/sales/invoices";
import {
  correctCustomerPayment,
  paymentSchema,
  recordCustomerPayment,
  recordCustomerRefund,
  refundSchema,
  voidCustomerPayment,
  voidCustomerRefund,
  voidSchema,
} from "@/modules/sales/payments";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let visa: BankAccount;
let invoiceId: string;

const d = (iso: string) => new Date(iso);
const payment = (amount: string, date = "2026-03-10", bankAccountId = checking.id) =>
  paymentSchema.parse({ paymentDate: date, amount, method: "check", bankAccountId, reference: "", notes: "" });
const refund = (amount: string, date = "2026-03-20") =>
  refundSchema.parse({ refundDate: date, amount, bankAccountId: checking.id, reason: "Service credit" });
const voiding = (date = "2026-03-25") => voidSchema.parse({ date, reason: "Check bounced" });
const pay = (amount: string, date?: string) => recordCustomerPayment(testDb, invoiceId, payment(amount, date), userId);

/** Business Revenue for Q1 2026 and the invoice's balance and status on 2026-03-31. */
async function snapshot() {
  const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-03-31"));
  const invoice = await testDb.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: { include: { refunds: true } } } });
  const paid = amountPaid(invoice);
  return {
    revenue: pl.totalIncome.toFixed(2),
    balance: invoice.total.minus(paid).toFixed(2),
    status: invoiceStatus(invoice, paid, d("2026-03-31")),
  };
}

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const open = (name: string, kind: BankAccount["kind"]) =>
    createBankAccount(testDb, { name, kind, openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId);
  checking = await open("Checking", "checking");
  visa = await open("Visa", "credit_card");
  const customer = await createCustomer(
    testDb,
    customerSchema.parse({ type: "company", name: "Acme", contactName: "", email: "", phone: "", billingAddress: "", taxId: "", termsDays: "", notes: "" }),
    userId,
  );
  // Invoice of 1,000.00 dated 2026-03-01, due 2026-04-15.
  const draft = await createDraft(
    testDb,
    invoiceSchema.parse({
      customerId: customer.id,
      invoiceDate: "2026-03-01",
      dueDate: "2026-04-15",
      description: "",
      discount: "",
      notes: "",
      items: [{ description: "Consulting", quantity: "10", unitPrice: "100" }],
    }),
    userId,
  );
  await sendInvoice(testDb, draft.id, userId);
  invoiceId = draft.id;
});

afterAll(() => testDb.$disconnect());

describe("Phase 2 acceptance: invoice, partial payment, full payment", () => {
  it("recognizes revenue only as payments arrive and tracks the balance", async () => {
    expect(await snapshot()).toEqual({ revenue: "0.00", balance: "1000.00", status: "sent" });
    await pay("400");
    expect(await snapshot()).toEqual({ revenue: "400.00", balance: "600.00", status: "partially_paid" });
    await pay("600", "2026-03-15");
    expect(await snapshot()).toEqual({ revenue: "1000.00", balance: "0.00", status: "paid" });

    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.assets.map((a) => `${a.name} ${a.amount.toFixed(2)}`)).toEqual(["Checking 1000.00"]);
    expect(bs.totalAssets.toFixed(2)).toBe(bs.totalLiabilities.plus(bs.totalEquity).toFixed(2));
  });
});

describe("payment rules", () => {
  it("refuses more than the balance, a draft or void invoice, and a credit card deposit account", async () => {
    await pay("400");
    await expect(pay("600.01")).rejects.toThrow("The payment is more than the balance of 600.00.");
    await expect(recordCustomerPayment(testDb, invoiceId, payment("10", "2026-03-10", visa.id), userId)).rejects.toThrow(
      "Choose an active bank or cash account.",
    );
    const draft = await createDraft(testDb, invoiceSchema.parse({ ...(await draftFields()) }), userId);
    await expect(recordCustomerPayment(testDb, draft.id, payment("10"), userId)).rejects.toThrow("Payments can only be recorded on sent invoices.");
    expect(await testDb.customerPayment.count()).toBe(1);
  });

  it("never overpays when payments arrive at the same time", async () => {
    // Without the invoice row lock, about 1 in 5 single rounds let an extra payment through.
    for (let round = 0; round < 5; round++) {
      const draft = await createDraft(testDb, invoiceSchema.parse({ ...(await draftFields()), items: [{ description: "X", quantity: "1", unitPrice: "1000" }] }), userId);
      await sendInvoice(testDb, draft.id, userId);
      const results = await Promise.allSettled(Array.from({ length: 4 }, () => recordCustomerPayment(testDb, draft.id, payment("300"), userId)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    }
  });

  it("rejects a payment in a closed period and leaves no payment behind", async () => {
    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-31") }, update: { booksClosedThrough: d("2026-03-31") } });
    await expect(pay("100")).rejects.toThrow(LedgerError);
    expect(await testDb.customerPayment.count()).toBe(0);
  });
});

describe("refunds", () => {
  it("reduces revenue and reopens the balance; limited to what is left on the payment", async () => {
    const p = await pay("1000");
    await recordCustomerRefund(testDb, p.id, refund("150"), userId);
    expect(await snapshot()).toEqual({ revenue: "850.00", balance: "150.00", status: "partially_paid" });
    await expect(recordCustomerRefund(testDb, p.id, refund("850.01"), userId)).rejects.toThrow("The refund is more than the 850.00 left on this payment.");
    await expect(recordCustomerRefund(testDb, p.id, refund("10", "2026-03-09"), userId)).rejects.toThrow("The refund date is before the payment date.");
  });

  it("voiding a refund restores revenue, unless the invoice would be overpaid", async () => {
    const p = await pay("1000");
    const r = await recordCustomerRefund(testDb, p.id, refund("150"), userId);
    await pay("150", "2026-03-22"); // balance back to 0
    await expect(voidCustomerRefund(testDb, r.id, voiding(), userId)).rejects.toThrow(/would make the invoice overpaid/);

    const later = await testDb.customerPayment.findFirstOrThrow({ where: { amount: 150 } });
    await voidCustomerPayment(testDb, later.id, voiding(), userId);
    await voidCustomerRefund(testDb, r.id, voiding(), userId);
    expect(await snapshot()).toEqual({ revenue: "1000.00", balance: "0.00", status: "paid" });
  });
});

describe("voids", () => {
  it("voiding a payment reverses its revenue on the void date and keeps the record", async () => {
    const p = await pay("400");
    await expect(voidCustomerPayment(testDb, p.id, voiding("2026-04-02"), userId)).resolves.toBeUndefined();
    // The March revenue stays; the reversal lands in April.
    expect((await snapshot()).revenue).toBe("400.00");
    const april = await profitAndLoss(testDb, d("2026-04-01"), d("2026-04-30"));
    expect(april.totalIncome.toFixed(2)).toBe("-400.00");
    const saved = await testDb.customerPayment.findUniqueOrThrow({ where: { id: p.id } });
    expect([saved.voidReason, (await snapshot()).balance]).toEqual(["Check bounced", "1000.00"]);
    await expect(voidCustomerPayment(testDb, p.id, voiding(), userId)).rejects.toThrow("This payment is already void.");
  });

  it("requires a payment's refunds to be voided first", async () => {
    const p = await pay("400");
    await recordCustomerRefund(testDb, p.id, refund("100"), userId);
    await expect(voidCustomerPayment(testDb, p.id, voiding(), userId)).rejects.toThrow("Void this payment's refunds first.");
  });

  it("blocks voiding an invoice until its payments are voided", async () => {
    const p = await pay("400");
    await expect(voidInvoice(testDb, invoiceId, "Wrong customer", userId)).rejects.toThrow(InvoiceError);
    await voidCustomerPayment(testDb, p.id, voiding(), userId);
    expect((await voidInvoice(testDb, invoiceId, "Wrong customer", userId)).status).toBe("void");
  });

  it("audits each payment, refund, and void", async () => {
    const p = await pay("400");
    const r = await recordCustomerRefund(testDb, p.id, refund("100"), userId);
    await voidCustomerRefund(testDb, r.id, voiding(), userId);
    const logs = await testDb.auditLog.findMany({ where: { recordType: { in: ["customer_payment", "customer_refund"] } }, orderBy: { createdAt: "asc" } });
    expect(logs.map((l) => `${l.action} ${l.recordType}`)).toEqual(["create customer_payment", "create customer_refund", "void customer_refund"]);
    expect(logs[2].reason).toBe("Check bounced");
  });
});

describe("correcting a payment in place", () => {
  const correct = (id: string, amount: string, date = "2026-03-12", bankAccountId = checking.id) =>
    correctCustomerPayment(testDb, id, payment(amount, date, bankAccountId), userId);

  it("replaces the record and its one ledger entry, and keeps the old ones in the audit log", async () => {
    const p = await pay("400");
    const savings = await createBankAccount(testDb, { name: "Savings", kind: "savings", openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId);
    const fixed = await correct(p.id, "450", "2026-03-12", savings.id);
    expect([fixed.amount.toFixed(2), fixed.bankAccountId]).toEqual(["450.00", savings.id]);
    expect(await snapshot()).toEqual({ revenue: "450.00", balance: "550.00", status: "partially_paid" });

    const entries = await testDb.journalEntry.findMany({ where: { sourceType: "customer_payment", sourceId: p.id } });
    expect(entries.map((e) => e.date.toISOString().slice(0, 10))).toEqual(["2026-03-12"]);
    const bs = await balanceSheet(testDb, d("2026-03-31"));
    expect(bs.assets.map((a) => `${a.name} ${a.amount.toFixed(2)}`)).toEqual(["Savings 450.00"]);

    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordId: p.id, action: "update" } });
    expect([log.reason, (log.before as { payment: { amount: string } }).payment.amount]).toEqual(["Corrected", "400"]);
  });

  it("allows up to the balance plus the payment's own amount", async () => {
    const p = await pay("400");
    await pay("500");
    await expect(correct(p.id, "500.01")).rejects.toThrow("The payment is more than the 500.00 left on the invoice.");
    await correct(p.id, "500");
    expect((await snapshot()).balance).toBe("0.00");
  });

  it("refuses a void payment, unvoided refunds, a credit card account, and closed books", async () => {
    const p = await pay("400");
    await expect(correct(p.id, "400", "2026-03-12", visa.id)).rejects.toThrow("Choose an active bank or cash account.");
    const r = await recordCustomerRefund(testDb, p.id, refund("100"), userId);
    await expect(correct(p.id, "300")).rejects.toThrow("This payment has refunds; void them first.");
    await voidCustomerRefund(testDb, r.id, voiding(), userId);
    await testDb.businessSettings.upsert({ where: { id: 1 }, create: { booksClosedThrough: d("2026-03-10") }, update: { booksClosedThrough: d("2026-03-10") } });
    await expect(correct(p.id, "300")).rejects.toThrow(LedgerError);
    expect((await testDb.customerPayment.findUniqueOrThrow({ where: { id: p.id } })).amount.toFixed(2)).toBe("400.00");

    await testDb.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: null } });
    await voidCustomerPayment(testDb, p.id, voiding(), userId);
    await expect(correct(p.id, "300")).rejects.toThrow("This payment is void; it cannot be edited.");
  });
});

/** Form fields for another draft for the same customer. */
async function draftFields() {
  const { customerId } = await testDb.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  return {
    customerId,
    invoiceDate: "2026-03-01",
    dueDate: "2026-03-31",
    description: "",
    discount: "",
    notes: "",
    items: [{ description: "More", quantity: "1", unitPrice: "50" }],
  };
}
