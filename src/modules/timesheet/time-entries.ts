import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { decimalText, isoDate, optionalText } from "@/lib/form";

/** Time entry form input: the project by name, the day worked, hours (up to 24, in hundredths), and notes. */
export const timeEntrySchema = z.object({
  project: z.string().trim().min(1, "Enter the project.").max(200),
  date: isoDate,
  hours: decimalText(2, "Enter hours, e.g. 2.5.").refine((v) => Number(v) > 0 && Number(v) <= 24, "Enter between 0.01 and 24 hours."),
  notes: optionalText(500),
});

export type TimeEntryInput = z.output<typeof timeEntrySchema>;

/** The project with this name, ignoring case, created when there is none. */
async function projectNamed(db: Pick<PrismaClient, "project">, name: string) {
  return (await db.project.findFirst({ where: { name: { equals: name, mode: "insensitive" } } })) ?? db.project.create({ data: { name } });
}

/** Record hours worked on a project for one day. */
export function addTimeEntry(db: PrismaClient, input: TimeEntryInput, userId: string) {
  return db.$transaction(async (tx) => {
    const project = await projectNamed(tx, input.project);
    const entry = await tx.timeEntry.create({ data: { projectId: project.id, date: input.date, hours: input.hours, notes: input.notes } });
    await audit(tx, { userId, action: "create", recordType: "time_entry", recordId: entry.id, after: entry });
    return entry;
  });
}

/** Remove a time entry. */
export function deleteTimeEntry(db: PrismaClient, id: string, userId: string) {
  return db.$transaction(async (tx) => {
    const before = await tx.timeEntry.delete({ where: { id } });
    await audit(tx, { userId, action: "delete", recordType: "time_entry", recordId: id, before });
  });
}

/** Projects by name. */
export function listProjects(db: PrismaClient) {
  return db.project.findMany({ orderBy: { name: "asc" } });
}

/** Time entries, newest day first, for one project when given. */
export function listTimeEntries(db: PrismaClient, projectId?: string) {
  return db.timeEntry.findMany({
    where: projectId ? { projectId } : {},
    include: { project: { select: { name: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}
