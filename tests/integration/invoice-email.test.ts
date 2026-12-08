import { extractText, getDocumentProxy } from "unpdf";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Mail } from "@/lib/mailer";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { defaultInvoiceEmail, emailInvoice, invoiceEmails, invoiceEmailSchema } from "@/modules/sales/invoice-email";
import { createDraft, invoiceSchema, sendInvoice, voidInvoice } from "@/modules/sales/invoices";
import { paymentSchema, recordCustomerPayment } from "@/modules/sales/payments";
import { invoicePdfData } from "@/modules/sales/pdf/invoice-data";
import { settingsSchema, updateSettings } from "@/modules/settings/settings";
import { createTestUser, resetDb, testDb } from "../test-db";

const today = new Date("2026-03-01");
let userId: string;
let customerId: string;
let sent: Mail[] = [];
const fakeSend = async (mail: Mail) => {
  sent.push(mail);
};
const input = invoiceEmailSchema.parse({ to: "ap@acme.test, owner@acme.test", subject: "Your invoice", message: "Hello" });

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const blank = { taxId: "", dbaName: "", address: "", phone: "", website: "", invoicePrefix: "INV", defaultTermsDays: "30", invoiceFooter: "", defaultBankAccountId: "" };
  await updateSettings(testDb, settingsSchema.parse({ ...blank, legalName: "Ateed Test LLC", email: "billing@ateed.test", paymentInstructions: "Pay by ACH to account 123." }), userId);
  const customer = await createCustomer(testDb, customerSchema.parse({ type: "company", name: "Acme", contactName: "Dana", email: "ap@acme.test", phone: "", taxId: "", termsDays: "", notes: "", billingAddress: "" }), userId);
  customerId = customer.id;
});

beforeEach(() => {
  sent = [];
});

afterAll(() => testDb.$disconnect());

/** A $1,000 invoice dated 2026-02-01, due 2026-03-03; sent unless `draft`. */
async function invoice(draft = false) {
  const d = await createDraft(testDb, invoiceSchema.parse({ customerId, invoiceDate: "2026-02-01", dueDate: "2026-03-03", description: "", discount: "", notes: "", items: [{ description: "Survey", quantity: "1", unitPrice: "1000" }] }), userId);
  return draft ? d : sendInvoice(testDb, d.id, userId);
}

describe("invoiceEmailSchema", () => {
  it("splits recipients on commas, semicolons, or spaces, and checks each", () => {
    expect(invoiceEmailSchema.parse({ to: "a@x.test; b@x.test  c@x.test", subject: "S", message: "M" }).to).toEqual(["a@x.test", "b@x.test", "c@x.test"]);
    expect(invoiceEmailSchema.safeParse({ to: "a@x.test, nope", subject: "S", message: "M" }).success).toBe(false);
    expect(invoiceEmailSchema.safeParse({ to: " ", subject: "S", message: "M" }).success).toBe(false);
    expect(invoiceEmailSchema.safeParse({ to: "1@x.test 2@x.test 3@x.test 4@x.test 5@x.test 6@x.test", subject: "S", message: "M" }).success).toBe(false);
  });
});

describe("emailInvoice", () => {
  it("sends the invoice PDF from the business, with replies to its email, and records it", async () => {
    const inv = await invoice();
    await emailInvoice(testDb, fakeSend, inv.id, input, today, userId);
    expect(sent).toHaveLength(1);
    const [mail] = sent;
    expect([mail.fromName, mail.to, mail.replyTo, mail.subject, mail.text]).toEqual(["Ateed Test LLC", ["ap@acme.test", "owner@acme.test"], "billing@ateed.test", "Your invoice", "Hello"]);
    expect(mail.attachments.map((a) => [a.filename, a.contentType])).toEqual([[`${inv.number}.pdf`, "application/pdf"]]);
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(mail.attachments[0].content)), { mergePages: true });
    expect(text).toContain(inv.number!);
    expect(text).toContain("$1,000.00");
    const log = await invoiceEmails(testDb, inv.id);
    expect(log.map((l) => l.to)).toEqual([["ap@acme.test", "owner@acme.test"]]);
  });

  it("copies the cc addresses and records them", async () => {
    const inv = await invoice();
    await emailInvoice(testDb, fakeSend, inv.id, input, today, userId, ["me@ateed.test"]);
    expect(sent[0].cc).toEqual(["me@ateed.test"]);
    expect(await invoiceEmails(testDb, inv.id)).toMatchObject([{ to: ["ap@acme.test", "owner@acme.test"], cc: ["me@ateed.test"] }]);
  });

  it("reads the cc-me checkbox as a flag", () => {
    expect(input.ccMe).toBe(false);
    expect(invoiceEmailSchema.parse({ to: "a@x.test", subject: "S", message: "M", ccMe: "on" }).ccMe).toBe(true);
  });

  it("refuses drafts and void invoices without sending", async () => {
    const draft = await invoice(true);
    await expect(emailInvoice(testDb, fakeSend, draft.id, input, today, userId)).rejects.toThrow("Mark the invoice as sent before emailing it.");
    const voided = await invoice();
    await voidInvoice(testDb, voided.id, "Wrong customer", userId);
    await expect(emailInvoice(testDb, fakeSend, voided.id, input, today, userId)).rejects.toThrow("A void invoice cannot be emailed.");
    expect(sent).toEqual([]);
  });

  it("records nothing when the mail server refuses", async () => {
    const inv = await invoice();
    const refuse = async () => {
      throw new Error("535 Username and Password not accepted");
    };
    await expect(emailInvoice(testDb, refuse, inv.id, input, today, userId)).rejects.toThrow("535");
    expect(await invoiceEmails(testDb, inv.id)).toEqual([]);
  });
});

describe("defaultInvoiceEmail", () => {
  it("names the invoice, total, due date, balance, and payment instructions", async () => {
    const inv = await invoice();
    const bank = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
    await recordCustomerPayment(testDb, inv.id, paymentSchema.parse({ paymentDate: "2026-02-10", amount: "400", method: "check", bankAccountId: bank.id, reference: "", notes: "" }), userId);
    const email = defaultInvoiceEmail(await invoicePdfData(testDb, inv.id, today), "Dana");
    expect(email.subject).toBe(`Invoice ${inv.number} from Ateed Test LLC`);
    expect(email.message).toBe(
      [
        "Hello Dana,",
        "",
        `Please find attached invoice ${inv.number} for $1,000.00, due Mar 3, 2026. The balance due is $600.00.`,
        "",
        "Pay by ACH to account 123.",
        "",
        "Thank you,",
        "Ateed Test LLC",
      ].join("\n"),
    );
  });
});

describe("defaultInvoiceEmail wording", () => {
  const pdf = { title: "INV-1", total: "$500.00", dueDate: "Apr 1, 2026", paymentInstructions: null, business: { name: "", lines: [] } } as unknown as Parameters<typeof defaultInvoiceEmail>[0];
  it("leaves out the balance when nothing is paid, says paid in full when it is, and signs off without a business name", () => {
    const unpaid = defaultInvoiceEmail({ ...pdf, balance: "$500.00" }, "Dana");
    expect(unpaid.subject).toBe("Invoice INV-1");
    expect(unpaid.message).toBe("Hello Dana,\n\nPlease find attached invoice INV-1 for $500.00, due Apr 1, 2026.\n\nThank you.");
    expect(defaultInvoiceEmail({ ...pdf, balance: "$0.00" }, "Dana").message).toContain("due Apr 1, 2026. It is paid in full.\n");
  });
});
