import { z } from "zod";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { formatDate } from "@/lib/dates";
import { decimalText, isoDate, optional, optionalText } from "@/lib/form";
import { dueDateFor } from "@/modules/sales/invoice-math";
import { insertDraft } from "@/modules/sales/invoices";
import { getSettings } from "@/modules/settings/settings";

/** A timesheet rule refused the change, e.g. deleting billed hours. */
export class TimesheetError extends Error {}

/** Project form input: its name, the customer billed for its hours, and the hourly rate (needed only to invoice). */
export const projectSchema = z.object({
  name: z.string().trim().min(1, "Enter the project name.").max(200),
  customerId: z.uuid("Choose a customer."),
  hourlyRate: optional(decimalText(4, "Enter a rate, e.g. 95 or 95.50.")),
});

export type ProjectInput = z.output<typeof projectSchema>;

/** Time entry form input: the project, the day worked, hours (up to 24, in hundredths), and notes. */
export const timeEntrySchema = z.object({
  projectId: z.uuid("Choose a project."),
  date: isoDate,
  hours: decimalText(2, "Enter hours, e.g. 2.5.").refine((v) => Number(v) > 0 && Number(v) <= 24, "Enter between 0.01 and 24 hours."),
  notes: optionalText(500),
});

export type TimeEntryInput = z.output<typeof timeEntrySchema>;

/** Run a project write, turning a duplicate name into a message. */
async function uniqueName<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new TimesheetError(`There is already a project named ${name}.`);
    throw e;
  }
}

export function createProject(db: PrismaClient, input: ProjectInput, userId: string) {
  return uniqueName(input.name, () =>
    db.$transaction(async (tx) => {
      const project = await tx.project.create({ data: input });
      await audit(tx, { userId, action: "create", recordType: "project", recordId: project.id, after: project });
      return project;
    }),
  );
}

/** Rename a project or change its customer or rate; invoices already made keep their lines. */
export function updateProject(db: PrismaClient, id: string, input: ProjectInput, userId: string) {
  return uniqueName(input.name, () =>
    db.$transaction(async (tx) => {
      const before = await tx.project.findUniqueOrThrow({ where: { id } });
      const after = await tx.project.update({ where: { id }, data: input });
      await audit(tx, { userId, action: "update", recordType: "project", recordId: id, before, after });
      return after;
    }),
  );
}

/** Projects by name, with their customer's name. */
export function listProjects(db: PrismaClient) {
  return db.project.findMany({ orderBy: { name: "asc" }, include: { customer: { select: { name: true } } } });
}

/** Record hours worked on a project for one day. */
export function addTimeEntry(db: PrismaClient, input: TimeEntryInput, userId: string) {
  return db.$transaction(async (tx) => {
    const entry = await tx.timeEntry.create({ data: input });
    await audit(tx, { userId, action: "create", recordType: "time_entry", recordId: entry.id, after: entry });
    return entry;
  });
}

/** Remove a time entry that has not been billed. */
export function deleteTimeEntry(db: PrismaClient, id: string, userId: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.timeEntry.findUniqueOrThrow({ where: { id } });
    const { count } = await tx.timeEntry.deleteMany({ where: { id, invoiceId: null } });
    if (count === 0) throw new TimesheetError("These hours are on an invoice. Delete the draft or void the invoice first.");
    await audit(tx, { userId, action: "delete", recordType: "time_entry", recordId: id, before });
  });
}

/** Time entries, newest day first, for one project when given, with the project's customer and the invoice billed on. */
export function listTimeEntries(db: PrismaClient, projectId?: string) {
  return db.timeEntry.findMany({
    where: projectId ? { projectId } : {},
    include: { project: { select: { name: true, customer: { select: { name: true } } } }, invoice: { select: { id: true, number: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

/** Invoice line text for one day's hours, e.g. "Project ABC - Jul 23, 2026 - Kickoff". */
const lineDescription = (project: string, date: Date, notes: string | null) => [project, formatDate(date), notes].filter(Boolean).join(" - ").slice(0, 500);

/** Turn a project's unbilled hours into a draft invoice for its customer: one line per entry at the project's rate, oldest first. */
export function invoiceUnbilledHours(db: PrismaClient, projectId: string, today: Date, userId: string) {
  return db.$transaction(async (tx) => {
    const project = await tx.project.findUniqueOrThrow({ where: { id: projectId }, include: { customer: true } });
    if (!project.customer || !project.hourlyRate) throw new TimesheetError("Set the project's customer and hourly rate first.");
    const entries = await tx.timeEntry.findMany({ where: { projectId, invoiceId: null }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
    if (entries.length === 0) throw new TimesheetError("This project has no unbilled hours.");
    const { defaultTermsDays } = await getSettings(tx);
    const rate = project.hourlyRate.toString();
    const invoice = await insertDraft(
      tx,
      {
        customerId: project.customer.id,
        invoiceDate: today,
        dueDate: dueDateFor(today, project.customer.termsDays ?? defaultTermsDays),
        description: project.name,
        discount: "0",
        notes: null,
        items: entries.map((e) => ({ description: lineDescription(project.name, e.date, e.notes), quantity: e.hours.toString(), unitPrice: rate, unit: "hr" as const })),
      },
      userId,
    );
    const { count } = await tx.timeEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) }, invoiceId: null }, data: { invoiceId: invoice.id } });
    if (count !== entries.length) throw new TimesheetError("Some of these hours were just billed. Reload and try again.");
    return invoice;
  });
}
