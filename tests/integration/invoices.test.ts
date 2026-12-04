import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createCustomer, customerSchema, setCustomerArchived } from "@/modules/sales/customers";
import {
  createDraft,
  deleteDraft,
  duplicateInvoice,
  InvoiceError,
  invoiceSchema,
  sendInvoice,
  updateDraft,
  voidInvoice,
} from "@/modules/sales/invoices";
import { renumberInvoice } from "@/modules/sales/invoice-number";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let customerId: string;

/** Parse a form-shaped invoice, defaulting to one 10 x $95 item dated 2026-03-01. */
const form = (fields: Record<string, unknown> = {}) =>
  invoiceSchema.parse({
    customerId,
    invoiceDate: "2026-03-01",
    dueDate: "2026-03-31",
    description: "",
    discount: "",
    notes: "",
    items: [{ description: "Consulting", quantity: "10", unitPrice: "95" }],
    ...fields,
  });

const errorsOf = (fields: Record<string, unknown>) => {
  const result = invoiceSchema.safeParse({ ...{ customerId, invoiceDate: "2026-03-01", dueDate: "2026-03-31", description: "", discount: "", notes: "" }, ...fields });
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
};

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  const customer = await createCustomer(testDb, customerSchema.parse({ type: "company", name: "Acme", contactName: "", email: "", phone: "", billingAddress: "", taxId: "", termsDays: "", notes: "" }), userId);
  customerId = customer.id;
});

afterAll(() => testDb.$disconnect());

describe("invoiceSchema", () => {
  it("treats a blank discount as 0", () => {
    expect(form().discount).toBe("0");
  });

  it("rejects no items, a due date before the invoice date, and a discount above the subtotal", () => {
    expect(errorsOf({ items: [] }).items).toEqual(["Add at least one item."]);
    const errors = errorsOf({ dueDate: "2026-02-28", discount: "950.01", items: [{ description: "X", quantity: "10", unitPrice: "95" }] });
    expect(errors.dueDate).toEqual(["Due date is before the invoice date."]);
    expect(errors.discount).toEqual(["Discount is more than the subtotal."]);
  });

  it("rejects a zero quantity and malformed amounts", () => {
    expect(invoiceSchema.safeParse({ ...form(), invoiceDate: "2026-03-01", dueDate: "2026-03-31", items: [{ description: "X", quantity: "0", unitPrice: "1" }] }).success).toBe(false);
    expect(errorsOf({ discount: "-5", items: [{ description: "X", quantity: "1", unitPrice: "1" }] }).discount).toBeDefined();
    expect(errorsOf({ discount: "1.234", items: [{ description: "X", quantity: "1", unitPrice: "1" }] }).discount).toBeDefined();
  });
});

describe("drafts", () => {
  it("stores computed line amounts and the total, and posts nothing", async () => {
    const invoice = await createDraft(
      testDb,
      form({
        discount: "50.25",
        items: [
          { description: "Consulting", quantity: "10", unitPrice: "95" },
          { description: "Travel", quantity: "2.5", unitPrice: "40.10" },
        ],
      }),
      userId,
    );
    const saved = await testDb.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { items: { orderBy: { position: "asc" } } } });
    expect(saved.items.map((i) => i.amount.toFixed(2))).toEqual(["950.00", "100.25"]);
    expect([saved.total.toFixed(2), saved.status, saved.number]).toEqual(["1000.00", "draft", null]);
    expect(await testDb.journalEntry.count()).toBe(0);
  });

  it("replaces the items on edit and audits it", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await updateDraft(testDb, invoice.id, form({ items: [{ description: "Design", quantity: "3", unitPrice: "100" }] }), userId);
    const saved = await testDb.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { items: true } });
    expect(saved.items.map((i) => i.description)).toEqual(["Design"]);
    expect(saved.total.toFixed(2)).toBe("300.00");
    const actions = (await testDb.auditLog.findMany({ where: { recordId: invoice.id }, orderBy: { createdAt: "asc" } })).map((l) => l.action);
    expect(actions).toEqual(["create", "update"]);
  });

  it("deletes a draft with its items", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await deleteDraft(testDb, invoice.id, userId);
    expect([await testDb.invoice.count(), await testDb.invoiceItem.count()]).toEqual([0, 0]);
  });

  it("refuses an archived customer", async () => {
    await setCustomerArchived(testDb, customerId, true, userId);
    await expect(createDraft(testDb, form(), userId)).rejects.toThrow("Choose an active customer.");
  });
});

describe("sending and numbering", () => {
  it("numbers from 1001 in one count across years, with the settings prefix", async () => {
    const a = await createDraft(testDb, form(), userId);
    const b = await createDraft(testDb, form(), userId);
    const c = await createDraft(testDb, form({ invoiceDate: "2027-01-05", dueDate: "2027-02-04" }), userId);
    expect((await sendInvoice(testDb, a.id, userId)).number).toBe("INV-1001");
    expect((await sendInvoice(testDb, c.id, userId)).number).toBe("INV-1002");
    await testDb.businessSettings.update({ where: { id: 1 }, data: { invoicePrefix: "ACM" } });
    expect((await sendInvoice(testDb, b.id, userId)).number).toBe("ACM-1003");
  });

  it("gives 20 drafts sent at the same time 20 different numbers, with no gaps", async () => {
    const drafts = await Promise.all(Array.from({ length: 20 }, () => createDraft(testDb, form(), userId)));
    const sent = await Promise.all(drafts.map((d) => sendInvoice(testDb, d.id, userId)));
    const numbers = sent.map((s) => s.number!).sort();
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => `INV-${1001 + i}`));
  });

  it("sends the same draft only once when sent twice at the same time, without using up a number", async () => {
    const draft = await createDraft(testDb, form(), userId);
    const results = await Promise.allSettled([sendInvoice(testDb, draft.id, userId), sendInvoice(testDb, draft.id, userId)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const next = await createDraft(testDb, form(), userId);
    expect((await sendInvoice(testDb, next.id, userId)).number).toBe("INV-1002");
  });

  it("locks a sent invoice against edit and delete", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await sendInvoice(testDb, invoice.id, userId);
    await expect(updateDraft(testDb, invoice.id, form(), userId)).rejects.toThrow(InvoiceError);
    await expect(deleteDraft(testDb, invoice.id, userId)).rejects.toThrow(InvoiceError);
    await expect(sendInvoice(testDb, invoice.id, userId)).rejects.toThrow("This invoice was already sent.");
  });

  it("is enforced by the database: a sent invoice must have a number", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await expect(testDb.invoice.update({ where: { id: invoice.id }, data: { status: "sent" } })).rejects.toThrow(/invoices_number_check/);
  });
});

describe("void and duplicate", () => {
  it("voids a sent invoice with a reason, audited; refuses drafts and blank reasons", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await expect(voidInvoice(testDb, invoice.id, "Mistake", userId)).rejects.toThrow(InvoiceError);
    await sendInvoice(testDb, invoice.id, userId);
    await expect(voidInvoice(testDb, invoice.id, "  ", userId)).rejects.toThrow("Enter a reason for voiding.");

    const voided = await voidInvoice(testDb, invoice.id, "Billed the wrong customer", userId);
    expect([voided.status, voided.voidReason, voided.number]).toEqual(["void", "Billed the wrong customer", "INV-1001"]);
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordId: invoice.id, action: "void" } });
    expect(log.reason).toBe("Billed the wrong customer");
  });

  it("refuses to void an invoice with an amount paid before go-live", async () => {
    const invoice = await createDraft(testDb, form(), userId);
    await sendInvoice(testDb, invoice.id, userId);
    await testDb.invoice.update({ where: { id: invoice.id }, data: { priorPaid: 100 } });
    await expect(voidInvoice(testDb, invoice.id, "Mistake", userId)).rejects.toThrow("This invoice has payments; it cannot be voided.");
  });

  it("duplicates into a new draft dated today with due date from the terms", async () => {
    const source = await createDraft(testDb, form({ discount: "10", description: "March work" }), userId);
    await sendInvoice(testDb, source.id, userId);
    const copy = await duplicateInvoice(testDb, source.id, new Date("2026-06-10"), userId);
    const saved = await testDb.invoice.findUniqueOrThrow({ where: { id: copy.id }, include: { items: true } });
    expect([saved.status, saved.number, saved.description, saved.total.toFixed(2)]).toEqual(["draft", null, "March work", "940.00"]);
    expect(saved.dueDate.toISOString().slice(0, 10)).toBe("2026-07-10"); // default terms 30 days
    expect(saved.items.map((i) => `${i.description} ${i.quantity} x ${i.unitPrice}`)).toEqual(["Consulting 10 x 95"]);
  });
});

describe("renumberInvoice", () => {
  const admin = () => ({ id: userId, role: "admin" });

  it("changes a sent invoice's number, keeps it in the audit log, and moves the count past a number ahead of it", async () => {
    const sent = await sendInvoice(testDb, (await createDraft(testDb, form(), userId)).id, userId);
    const renamed = await renumberInvoice(testDb, sent.id, "INV-1050", admin());
    expect(renamed.number).toBe("INV-1050");
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordId: sent.id, reason: { startsWith: "Renumbered" } } });
    expect(log.reason).toBe("Renumbered from INV-1001 to INV-1050");
    expect((await sendInvoice(testDb, (await createDraft(testDb, form(), userId)).id, userId)).number).toBe("INV-1051");

    // A number in another form does not move the count.
    await renumberInvoice(testDb, sent.id, "A-77", admin());
    expect((await sendInvoice(testDb, (await createDraft(testDb, form(), userId)).id, userId)).number).toBe("INV-1052");
  });

  it("refuses a number in use, a draft, the same number, and non-administrators", async () => {
    const first = await sendInvoice(testDb, (await createDraft(testDb, form(), userId)).id, userId);
    const second = await sendInvoice(testDb, (await createDraft(testDb, form(), userId)).id, userId);
    await expect(renumberInvoice(testDb, second.id, first.number!, admin())).rejects.toThrow("Another invoice is already numbered INV-1001.");
    await expect(renumberInvoice(testDb, second.id, "INV-1002", admin())).rejects.toThrow("already this invoice's number");
    const draft = await createDraft(testDb, form(), userId);
    await expect(renumberInvoice(testDb, draft.id, "INV-9000", admin())).rejects.toThrow("A draft gets its number when it is sent.");
    await expect(renumberInvoice(testDb, second.id, "INV-9000", { id: userId, role: "user" })).rejects.toThrow(InvoiceError);
  });
});

describe("line units", () => {
  it("saves a line's unit (hr or qty, or none) and copies it to a duplicate", async () => {
    const items = [
      { description: "Consulting", quantity: "5", unitPrice: "95", unit: "hr" },
      { description: "Cable", quantity: "2", unitPrice: "10", unit: "qty" },
      { description: "Travel", quantity: "1", unitPrice: "40", unit: "" },
    ];
    const draft = await createDraft(testDb, form({ items }), userId);
    const copy = await duplicateInvoice(testDb, draft.id, new Date("2026-04-01"), userId);
    for (const id of [draft.id, copy.id]) {
      const lines = await testDb.invoiceItem.findMany({ where: { invoiceId: id }, orderBy: { position: "asc" } });
      expect(lines.map((l) => l.unit)).toEqual(["hr", "qty", null]);
    }
    expect(errorsOf({ items: [{ description: "X", quantity: "1", unitPrice: "1", unit: "day" }] })).toHaveProperty("items");
  });
});
