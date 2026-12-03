import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { billSchema, createDraftBill, openBill } from "@/modules/purchases/bills";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { payables, receivables } from "@/modules/reporting/aging";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { createDraft, invoiceSchema, sendInvoice, voidInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment } from "@/modules/sales/payments";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let bankId: string;
const today = new Date("2026-06-30");

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  bankId = (await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId)).id;
});

afterAll(() => testDb.$disconnect());

describe("receivables and payables", () => {
  it("list only sent invoices and open bills with a balance, aged against today", async () => {
    const customer = await createCustomer(testDb, customerSchema.parse({ type: "company", name: "Acme", contactName: "", email: "", phone: "", taxId: "", termsDays: "", notes: "", billingAddress: "" }), userId);
    const invoice = (amount: string, due: string) =>
      createDraft(testDb, invoiceSchema.parse({ customerId: customer.id, invoiceDate: "2026-04-01", dueDate: due, description: "", discount: "", notes: "", items: [{ description: "Work", quantity: "1", unitPrice: amount }] }), userId);
    const pay = (id: string, amount: string) =>
      recordCustomerPayment(testDb, id, paymentSchema.parse({ paymentDate: "2026-05-10", amount, method: "check", bankAccountId: bankId, reference: "", notes: "" }), userId);

    const partial = await sendInvoice(testDb, (await invoice("1000", "2026-05-01")).id, userId);
    await pay(partial.id, "400");
    const paid = await sendInvoice(testDb, (await invoice("250", "2026-05-01")).id, userId);
    await pay(paid.id, "250");
    await invoice("75", "2026-07-01");
    const voided = await sendInvoice(testDb, (await invoice("90", "2026-05-01")).id, userId);
    await voidInvoice(testDb, voided.id, "Sent by mistake", userId);

    const ar = await receivables(testDb, today);
    expect(ar.items.map((i) => [i.number, i.balance.toFixed(2), i.bucket])).toEqual([[partial.number, "600.00", "31-60"]]);
    expect([ar.total.toFixed(2), ar.overdue.toFixed(2), ar.parties[0].name]).toEqual(["600.00", "600.00", "Acme"]);

    const vendor = await createVendor(testDb, vendorSchema.parse({ name: "Supplier", contactName: "", email: "", phone: "", taxId: "", termsDays: "", address: "", notes: "" }), userId);
    const opex = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
    const category = await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId: opex }), userId);
    const bill = (number: string, amount: string) =>
      createDraftBill(testDb, billSchema.parse({ vendorId: vendor.id, billNumber: number, billDate: "2026-06-01", dueDate: "2026-07-15", description: "", notes: "", items: [{ description: "Box", categoryId: category.id, amount }] }), userId);
    await openBill(testDb, (await bill("V-1", "300")).id, userId);
    await bill("V-2", "50");

    const ap = await payables(testDb, today);
    expect(ap.items.map((i) => [i.number, i.balance.toFixed(2), i.bucket])).toEqual([["V-1", "300.00", "current"]]);
    expect([ap.total.toFixed(2), ap.overdue.toFixed(2)]).toEqual(["300.00", "0.00"]);
  });
});
