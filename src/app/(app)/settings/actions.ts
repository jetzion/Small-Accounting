"use server";

import { z } from "zod";
import { submittedValues } from "@/lib/form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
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
