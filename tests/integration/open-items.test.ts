import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { BankAccount } from "@/generated/prisma/client";
import type { Table } from "@/lib/import-table";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { amountPaid } from "@/modules/accounting/paid";
import { createBankAccount } from "@/modules/banking/accounts";
import { importOpenItems } from "@/modules/golive/open-items";
import type { OpenItemMapping } from "@/modules/golive/open-items-import";
import { billStatus } from "@/modules/purchases/bill-math";
import { billPaymentSchema, recordBillPayment, voidBill } from "@/modules/purchases/bill-payments";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { profitAndLoss } from "@/modules/reporting/reports";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { invoiceStatus } from "@/modules/sales/invoice-math";
import { createDraft, invoiceSchema, sendInvoice, voidInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment } from "@/modules/sales/payments";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let checking: BankAccount;
let suppliesId: string;

const d = (iso: string) => new Date(iso);
const HEADER = ["Name", "Number", "Date", "Due", "Total", "Paid", "Category", "Description"];
const MAP: OpenItemMapping = { party: 0, number: 1, date: 2, dueDate: 3, total: 4, paid: 5, category: 6, description: 7 };
const file = (...rows: string[][]): Table => [HEADER, ...rows];
const importInvoices = (table: Table) => importOpenItems(testDb, "invoice", table, MAP, null, userId);
const importBills = (table: Table) => importOpenItems(testDb, "bill", table, MAP, suppliesId, userId);
const ledgerEntries = () => testDb.journalEntry.count();

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: d("2026-01-01") }, userId);
  const blank = { contactName: "", email: "", phone: "", taxId: "", termsDays: "", notes: "" };
  await createCustomer(testDb, customerSchema.parse({ ...blank, type: "company", name: "Acme", billingAddress: "" }), userId);
  await createVendor(testDb, vendorSchema.parse({ ...blank, name: "Office Depot", address: "" }), userId);
  const opex = await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } });
  suppliesId = (await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId: opex.id }), userId)).id;
});

afterAll(() => testDb.$disconnect());

describe("open invoices at go-live", () => {
  it("import as sent with the amount already paid, post nothing, and later payments count as revenue", async () => {
    const plan = await importInvoices(file(["Acme", "1042", "2026-02-15", "2026-03-15", "1,000.00", "400", "", "Website"]));
    expect(plan.errors).toEqual([]);
    const invoice = await testDb.invoice.findFirstOrThrow({ include: { items: true, payments: { include: { refunds: true } } } });
    expect([invoice.number, invoice.status, invoice.total.toFixed(2), invoice.priorPaid.toFixed(2)]).toEqual(["1042", "sent", "1000.00", "400.00"]);
    expect(invoice.items.map((i) => [i.description, i.amount.toFixed(2)])).toEqual([["Website", "1000.00"]]);
    expect(invoiceStatus(invoice, amountPaid(invoice), d("2026-03-01"))).toBe("partially_paid");
    expect(await ledgerEntries()).toBe(0);

    const payment = (amount: string) => paymentSchema.parse({ paymentDate: "2026-03-10", amount, method: "check", bankAccountId: checking.id, reference: "", notes: "" });
    await expect(recordCustomerPayment(testDb, invoice.id, payment("600.01"), userId)).rejects.toThrow(/balance/);
    await recordCustomerPayment(testDb, invoice.id, payment("600"), userId);
    const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-12-31"));
    expect(pl.totalIncome.toFixed(2)).toBe("600.00");
    await expect(voidInvoice(testDb, invoice.id, "Mistake", userId)).rejects.toThrow("has payments");
  });

  it("moves the numbering past an imported number in this app's format", async () => {
    await importInvoices(file(["Acme", "INV-2026-0007", "2026-02-15", "", "100", "", "", ""]));
    const customerId = (await testDb.customer.findFirstOrThrow()).id;
    const draft = await createDraft(
      testDb,
      invoiceSchema.parse({ customerId, invoiceDate: "2026-03-01", dueDate: "2026-03-31", description: "", discount: "", notes: "", items: [{ description: "Work", quantity: "1", unitPrice: "50" }] }),
      userId,
    );
    expect((await sendInvoice(testDb, draft.id, userId)).number).toBe("INV-2026-0008");
  });

  it("creates nothing when any row has an error", async () => {
    const plan = await importInvoices(file(["Acme", "1", "2026-02-15", "", "100", "", "", ""], ["Nobody", "2", "2026-02-15", "", "100", "", "", ""]));
    expect(plan.errors).toEqual([{ line: 3, message: 'No active customer named "Nobody".' }]);
    expect(await testDb.invoice.count()).toBe(0);
  });

  it("a file imported twice at the same time is created once", async () => {
    const table = file(["Acme", "1042", "2026-02-15", "", "100", "", "", ""], ["Acme", "1043", "2026-02-16", "", "200", "", "", ""]);
    const results = await Promise.all([importInvoices(table), importInvoices(table), importInvoices(table)]);
    expect(results.filter((r) => r.errors.length === 0)).toHaveLength(1);
    expect(await testDb.invoice.count()).toBe(2);
  });
});

describe("open bills at go-live", () => {
  it("import as open with the amount already paid; the rest is expensed when paid", async () => {
    const plan = await importBills(file(["Office Depot", "", "2026-02-01", "", "300", "100", "", ""]));
    expect(plan.errors).toEqual([]);
    const bill = await testDb.vendorBill.findFirstOrThrow({ include: { items: true, payments: { include: { refunds: true } } } });
    expect([bill.status, bill.billNumber, bill.priorPaid.toFixed(2), bill.dueDate.toISOString().slice(0, 10)]).toEqual(["open", null, "100.00", "2026-03-03"]);
    expect(bill.items.map((i) => [i.description, i.categoryId, i.amount.toFixed(2)])).toEqual([["Balance at go-live", suppliesId, "300.00"]]);
    expect(billStatus(bill, amountPaid(bill), d("2026-03-01"))).toBe("partially_paid");
    expect(await ledgerEntries()).toBe(0);

    const payment = billPaymentSchema.parse({ paymentDate: "2026-03-10", amount: "200", method: "check", bankAccountId: checking.id, reference: "", notes: "" });
    await recordBillPayment(testDb, bill.id, payment, userId);
    const pl = await profitAndLoss(testDb, d("2026-01-01"), d("2026-12-31"));
    expect(pl.expenses.map((e) => `${e.code} ${e.amount.toFixed(2)}`)).toEqual(["6000 200.00"]);
    await expect(voidBill(testDb, bill.id, "Mistake", userId)).rejects.toThrow("has payments");
  });

  it("unnumbered bills imported twice at the same time are created once", async () => {
    for (let round = 1; round <= 5; round++) {
      const table = file(["Office Depot", "", `2026-02-0${round}`, "", "300", "", "", ""]);
      const results = await Promise.all(Array.from({ length: 4 }, () => importBills(table)));
      expect(results.filter((r) => r.errors.length === 0)).toHaveLength(1);
    }
    expect(await testDb.vendorBill.count()).toBe(5);
  });

  it("a second import of the same unnumbered bill is refused", async () => {
    await importBills(file(["Office Depot", "", "2026-02-01", "", "300", "", "", ""]));
    const again = await importBills(file(["Office Depot", "", "2026-02-01", "", "300", "", "", ""]));
    expect(again.errors).toEqual([{ line: 2, message: "Same vendor, date, and total as an existing one; add the bill number." }]);
    expect(await testDb.vendorBill.count()).toBe(1);
  });

  it("audits each imported item", async () => {
    await importBills(file(["Office Depot", "A", "2026-02-01", "", "300", "", "", ""], ["Office Depot", "B", "2026-02-02", "", "50", "", "", ""]));
    const logs = await testDb.auditLog.findMany({ where: { recordType: "vendor_bill" } });
    expect(logs.map((l) => `${l.action} ${l.reason}`)).toEqual(["create Open item imported at go-live", "create Open item imported at go-live"]);
  });
});
