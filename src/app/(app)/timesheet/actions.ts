"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { addTimeEntry, deleteTimeEntry, timeEntrySchema } from "@/modules/timesheet/time-entries";

export interface TimeEntryState {
  fieldErrors?: FieldErrors;
  /** What was submitted, shown again after React resets the form; after a save, only the project and date. */
  values?: Record<string, string>;
  /** Changes on every save so the form starts fresh. */
  savedAt?: number;
}

/** Record a time entry; keeps the project and date for the next one. */
export async function addTimeEntryAction(_prev: TimeEntryState, formData: FormData): Promise<TimeEntryState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = timeEntrySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  await addTimeEntry(prisma, parsed.data, user.id);
  refresh();
  return { values: { project: values.project, date: values.date }, savedAt: Date.now() };
}

/** Delete a time entry. */
export async function deleteTimeEntryAction(id: string) {
  const { user } = await requireSession();
  await deleteTimeEntry(prisma, z.uuid().parse(id), user.id);
  refresh();
}
