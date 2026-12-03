import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { createDraft, invoiceSchema, sendInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment } from "@/modules/sales/payments";
import { invoicePdfData, type InvoicePdfData } from "@/modules/sales/pdf/invoice-data";
import { renderInvoicePdf } from "@/modules/sales/pdf/render";
import { createTestUser, resetDb, testDb } from "../test-db";

let invoiceId: string;
let data: InvoicePdfData;
const today = new Date("2026-03-20");

beforeAll(async () => {
  await resetDb();
  const userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  await testDb.businessSettings.create({
    data: {
      legalName: "Acme Services LLC",
      address: "1 Main St\nSpringfield, IL 62701",
      email: "billing@acme.test",
      paymentInstructions: "ACH to account 0001, routing 0002",
      invoiceFooter: "Thank you for your business.",
    },
  });
  await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
  const customer = await createCustomer(
    testDb,
    customerSchema.parse({ type: "company", name: "Globex", contactName: "Hank Scorpio", email: "", phone: "", billingAddress: "500 Cypress Creek", taxId: "", termsDays: "", notes: "" }),
    userId,
  );
  const draft = await createDraft(
    testDb,
    invoiceSchema.parse({
      customerId: customer.id,
      invoiceDate: "2026-03-01",
      dueDate: "2026-03-31",
      description: "March services",
      discount: "50",
      notes: "PO 7781",
      items: [
        { description: "Consulting", quantity: "10", unitPrice: "95" },
        { description: "Travel", quantity: "1", unitPrice: "100" },
      ],
    }),
    userId,
  );
  invoiceId = draft.id;
});

afterAll(() => testDb.$disconnect());

describe("invoice PDF data", () => {
  it("shows a draft as DRAFT with formatted totals", async () => {
    data = await invoicePdfData(testDb, invoiceId, today);
    expect([data.title, data.status, data.subtotal, data.discount, data.total, data.balance]).toEqual([
      "DRAFT", "draft", "$1,050.00", "-$50.00", "$1,000.00", "$1,000.00",
    ]);
    expect(data.business.lines).toEqual(["1 Main St", "Springfield, IL 62701", "billing@acme.test"]);
    expect(data.billTo).toEqual({ name: "Globex", lines: ["Hank Scorpio", "500 Cypress Creek"] });
  });

  it("shows the number, amount paid, and balance once sent and partly paid", async () => {
    const userId = (await testDb.user.findFirstOrThrow()).id;
    await sendInvoice(testDb, invoiceId, userId);
    const checking = await testDb.bankAccount.findFirstOrThrow();
    await recordCustomerPayment(
      testDb,
      invoiceId,
      paymentSchema.parse({ paymentDate: "2026-03-10", amount: "400", method: "ach", bankAccountId: checking.id, reference: "", notes: "" }),
      userId,
    );
    data = await invoicePdfData(testDb, invoiceId, today);
    expect([data.title, data.status, data.paid, data.balance]).toEqual(["INV-2026-0001", "partially_paid", "$400.00", "$600.00"]);
  });
});

describe("rendered PDF", () => {
  it("is a PDF whose text has the invoice details, instructions, and footer", async () => {
    const pdf = await renderInvoicePdf(data);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
    for (const expected of [
      "Acme Services LLC", "INVOICE", "INV-2026-0001", "PARTIALLY PAID", "Globex", "Hank Scorpio",
      "Mar 1, 2026", "Mar 31, 2026", "March services", "Consulting", "$950.00", "Travel",
      "Subtotal", "$1,050.00", "-$50.00", "$1,000.00", "$400.00", "Balance due", "$600.00",
      "ACH to account 0001, routing 0002", "PO 7781", "Thank you for your business.",
    ]) {
      expect(text, expected).toContain(expected);
    }
  });
});
