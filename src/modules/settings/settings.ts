import { z } from "zod";
import type { BusinessSettings, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";

const SETTINGS_ID = 1;

/** Optional text: trimmed, with an empty value stored as null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

/** Optional formatted value (email, URL, id): empty means null. */
const optional = <T extends z.ZodType<string>>(schema: T) =>
  z
    .literal("")
    .or(schema)
    .transform((v) => v || null);

/** Settings form input, as submitted by the settings page. */
export const settingsSchema = z.object({
  legalName: z.string().trim().min(1, "Legal name is required.").max(200),
  dbaName: optionalText(200),
  address: optionalText(500),
  phone: optionalText(50),
  email: optional(z.email("Enter a valid email address.")),
  website: optional(z.url("Enter a full URL, e.g. https://example.com.")),
  taxId: optionalText(50),
  invoicePrefix: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,10}$/, "Use 1-10 letters, digits, or dashes."),
  defaultTermsDays: z.coerce.number().int("Enter whole days.").min(0).max(365, "At most 365 days."),
  invoiceFooter: optionalText(1000),
  paymentInstructions: optionalText(1000),
  defaultBankAccountId: optional(z.uuid()),
});

export type SettingsInput = z.output<typeof settingsSchema>;

/** The business settings row, created with defaults on first read. */
export async function getSettings(db: Pick<PrismaClient, "businessSettings">): Promise<BusinessSettings> {
  return db.businessSettings.upsert({ where: { id: SETTINGS_ID }, create: {}, update: {} });
}

/** Save the settings and record the change in the audit log. */
export async function updateSettings(db: PrismaClient, input: SettingsInput, userId: string): Promise<BusinessSettings> {
  return db.$transaction(async (tx) => {
    const before = await getSettings(tx);
    const after = await tx.businessSettings.update({ where: { id: SETTINGS_ID }, data: input });
    await audit(tx, { userId, action: "update", recordType: "business_settings", recordId: String(SETTINGS_ID), before, after });
    return after;
  });
}
