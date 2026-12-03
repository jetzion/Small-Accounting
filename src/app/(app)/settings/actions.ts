"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { today } from "@/lib/dates";
import { submittedValues } from "@/lib/form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { PeriodError, periodSchema, setBooksClosedThrough } from "@/modules/settings/period";
import { SettingsError, settingsSchema, updateSettings } from "@/modules/settings/settings";

export interface SaveSettingsState {
  status: "idle" | "saved" | "invalid";
  fieldErrors?: Record<string, string[] | undefined>;
  /** What was submitted, shown again after React resets the form. */
  values?: Record<string, string>;
}

/** Validate and save the settings form. Checks the session itself: actions are reachable by direct POST. */
export async function saveSettings(_prev: SaveSettingsState, formData: FormData): Promise<SaveSettingsState> {
  const { user } = await requireSession();
  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  const values = submittedValues(formData);
  if (!parsed.success) return { status: "invalid", fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    await updateSettings(prisma, parsed.data, user.id);
  } catch (e) {
    if (e instanceof SettingsError) return { status: "invalid", fieldErrors: { defaultBankAccountId: [e.message] }, values };
    throw e;
  }
  return { status: "saved", values };
}

export interface PeriodState {
  status: "idle" | "saved" | "invalid";
  fieldErrors?: Record<string, string[] | undefined>;
  error?: string;
  values?: Record<string, string>;
}

/** Close or reopen the books. The rules (admin only, no future date) are in setBooksClosedThrough. */
export async function setPeriodAction(_prev: PeriodState, formData: FormData): Promise<PeriodState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = periodSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "invalid", fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    await setBooksClosedThrough(prisma, parsed.data, user, today());
  } catch (e) {
    if (e instanceof PeriodError) return { status: "invalid", error: e.message, values };
    throw e;
  }
  revalidatePath("/settings");
  return { status: "saved" };
}
