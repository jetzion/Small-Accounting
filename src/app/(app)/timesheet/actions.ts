"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import {
  addTimeEntry,
  createProject,
  deleteTimeEntry,
  invoiceUnbilledHours,
  projectSchema,
  TimesheetError,
  timeEntrySchema,
  updateProject,
} from "@/modules/timesheet/time-entries";

export interface FormState {
  fieldErrors?: FieldErrors;
  formError?: string;
  /** What was submitted, shown again after React resets the form. */
  values?: Record<string, string>;
  /** Changes on every save so a form can start fresh. */
  savedAt?: number;
}

/** Record a time entry; keeps the project and date for the next one. */
export async function addTimeEntryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = timeEntrySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  await addTimeEntry(prisma, parsed.data, user.id);
  refresh();
  return { values: { projectId: values.projectId, date: values.date }, savedAt: Date.now() };
}

/** Delete a time entry. */
export async function deleteTimeEntryAction(id: string) {
  const { user } = await requireSession();
  await deleteTimeEntry(prisma, z.uuid().parse(id), user.id);
  refresh();
}

/** Create (id null) or update a project. */
export async function saveProjectAction(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = projectSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    if (id) await updateProject(prisma, z.uuid().parse(id), parsed.data, user.id);
    else await createProject(prisma, parsed.data, user.id);
  } catch (e) {
    if (e instanceof TimesheetError) return { fieldErrors: { name: [e.message] }, values };
    throw e;
  }
  refresh();
  return { values: id ? values : undefined, savedAt: Date.now() };
}

/** Make a draft invoice from the project's unbilled hours and open it. */
export async function invoiceHoursAction(projectId: string): Promise<FormState> {
  const { user } = await requireSession();
  let invoiceId: string;
  try {
    invoiceId = (await invoiceUnbilledHours(prisma, z.uuid().parse(projectId), today(), user.id)).id;
  } catch (e) {
    if (e instanceof TimesheetError) return { formError: e.message };
    throw e;
  }
  redirect(`/invoices/${invoiceId}`);
}
