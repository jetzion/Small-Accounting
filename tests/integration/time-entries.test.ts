import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createCustomer, customerSchema } from "@/modules/sales/customers";
import { deleteDraft, sendInvoice, voidInvoice } from "@/modules/sales/invoices";
import {
  addTimeEntry,
  createProject,
  deleteTimeEntry,
  invoiceUnbilledHours,
  listProjects,
  listTimeEntries,
  projectSchema,
  timeEntrySchema,
  updateProject,
} from "@/modules/timesheet/time-entries";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let customerId: string;
const today = new Date("2026-08-01");
const project = (name: string, hourlyRate = "") => createProject(testDb, projectSchema.parse({ name, customerId, hourlyRate }), userId);
const hours = (projectId: string, date: string, h: string, notes = "") => addTimeEntry(testDb, timeEntrySchema.parse({ projectId, date, hours: h, notes }), userId);

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const customer = await createCustomer(testDb, customerSchema.parse({ type: "company", name: "Acme", contactName: "", email: "", phone: "", taxId: "", termsDays: "15", notes: "", billingAddress: "" }), userId);
  customerId = customer.id;
});

beforeEach(async () => {
  await testDb.timeEntry.deleteMany();
  await testDb.project.deleteMany();
  await testDb.invoice.deleteMany();
});

afterAll(() => testDb.$disconnect());

describe("schemas", () => {
  it("accept hours in hundredths up to 24 and refuse the rest", () => {
    const id = crypto.randomUUID();
    expect(timeEntrySchema.parse({ projectId: id, date: "2026-07-23", hours: "2.5", notes: "" }).hours).toBe("2.5");
    for (const h of ["0", "24.01", "2.555", "abc", ""]) {
      expect(timeEntrySchema.safeParse({ projectId: id, date: "2026-07-23", hours: h, notes: "" }).success, h).toBe(false);
    }
    expect(timeEntrySchema.safeParse({ projectId: "", date: "2026-07-23", hours: "1", notes: "" }).success).toBe(false);
  });

  it("require a project's name and customer; the rate is optional", () => {
    expect(projectSchema.parse({ name: "P", customerId: crypto.randomUUID(), hourlyRate: "" }).hourlyRate).toBeNull();
    expect(projectSchema.safeParse({ name: "P", customerId: "", hourlyRate: "100" }).success).toBe(false);
    expect(projectSchema.safeParse({ name: " ", customerId: crypto.randomUUID(), hourlyRate: "100" }).success).toBe(false);
  });
});

describe("projects and time entries", () => {
  it("lists projects with their customer and refuses a duplicate name", async () => {
    const p = await project("Project ABC", "100");
    await expect(project("Project ABC")).rejects.toThrow("There is already a project named Project ABC.");
    await updateProject(testDb, p.id, projectSchema.parse({ name: "Project ABC2", customerId, hourlyRate: "120" }), userId);
    expect((await listProjects(testDb)).map((x) => [x.name, x.customer?.name, x.hourlyRate?.toString()])).toEqual([["Project ABC2", "Acme", "120"]]);
  });

  it("lists entries newest first with project and customer, one project's when asked, and deletes", async () => {
    const a = await project("Alpha");
    const b = await project("Beta");
    const first = await hours(a.id, "2026-07-23", "2.5", "Kickoff");
    await hours(a.id, "2026-07-24", "1.25");
    await hours(b.id, "2026-07-22", "4");
    const all = await listTimeEntries(testDb);
    expect(all.map((e) => [e.project.name, e.project.customer?.name, e.date.toISOString().slice(0, 10), e.hours.toString(), e.notes])).toEqual([
      ["Alpha", "Acme", "2026-07-24", "1.25", null],
      ["Alpha", "Acme", "2026-07-23", "2.5", "Kickoff"],
      ["Beta", "Acme", "2026-07-22", "4", null],
    ]);
    expect((await listTimeEntries(testDb, b.id)).map((e) => e.project.name)).toEqual(["Beta"]);
    await deleteTimeEntry(testDb, first.id, userId);
    expect(await listTimeEntries(testDb, a.id)).toHaveLength(1);
  });
});

describe("invoiceUnbilledHours", () => {
  /** Project ABC at $100/hr, with 2.5 hours on Jul 23 and 1.25 on Jul 22. */
  async function billableProject() {
    const p = await project("Project ABC", "100");
    await hours(p.id, "2026-07-23", "2.5", "Kickoff");
    await hours(p.id, "2026-07-22", "1.25");
    return p.id;
  }

  it("refuses without an hourly rate", async () => {
    const p = await project("No rate");
    await hours(p.id, "2026-07-23", "1");
    await expect(invoiceUnbilledHours(testDb, p.id, today, userId)).rejects.toThrow("Set the project's customer and hourly rate first.");
  });

  it("makes a draft for the customer, one line per day oldest first, and bills each hour once", async () => {
    const projectId = await billableProject();
    const invoice = await invoiceUnbilledHours(testDb, projectId, today, userId);
    const draft = await testDb.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: { items: { orderBy: { position: "asc" } } } });
    expect([draft.status, draft.customerId, draft.dueDate.toISOString().slice(0, 10), draft.total.toString()]).toEqual(["draft", customerId, "2026-08-16", "375"]);
    expect(draft.items.map((i) => [i.description, i.quantity.toString(), i.unitPrice.toString(), i.unit, i.amount.toString()])).toEqual([
      ["Project ABC - Jul 22, 2026", "1.25", "100", "hr", "125"],
      ["Project ABC - Jul 23, 2026 - Kickoff", "2.5", "100", "hr", "250"],
    ]);
    expect((await listTimeEntries(testDb, projectId)).map((e) => e.invoice?.id)).toEqual([invoice.id, invoice.id]);
    await expect(invoiceUnbilledHours(testDb, projectId, today, userId)).rejects.toThrow("This project has no unbilled hours.");
    await hours(projectId, "2026-07-24", "3");
    const next = await testDb.invoice.findUniqueOrThrow({ where: { id: (await invoiceUnbilledHours(testDb, projectId, today, userId)).id }, include: { items: true } });
    expect(next.items.map((i) => i.quantity.toString())).toEqual(["3"]);
  });

  it("keeps billed hours from being deleted", async () => {
    const projectId = await billableProject();
    await invoiceUnbilledHours(testDb, projectId, today, userId);
    const [billed] = await listTimeEntries(testDb, projectId);
    await expect(deleteTimeEntry(testDb, billed.id, userId)).rejects.toThrow("These hours are on an invoice.");
  });

  it("makes hours billable again when the draft is deleted or the invoice voided", async () => {
    const projectId = await billableProject();
    const unbilled = async () => (await listTimeEntries(testDb, projectId)).filter((e) => !e.invoice).length;
    const draft = await invoiceUnbilledHours(testDb, projectId, today, userId);
    await deleteDraft(testDb, draft.id, userId);
    expect(await unbilled()).toBe(2);
    const sent = await sendInvoice(testDb, (await invoiceUnbilledHours(testDb, projectId, today, userId)).id, userId);
    expect(await unbilled()).toBe(0);
    await voidInvoice(testDb, sent.id, "Wrong rate", userId);
    expect(await unbilled()).toBe(2);
  });
});
