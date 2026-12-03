import { z } from "zod";
import type { BusinessSettings, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { optional, optionalText, termsDays } from "@/lib/form";
import { DEPOSIT_KINDS } from "@/modules/banking/kinds";

const SETTINGS_ID = 1;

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
  defaultTermsDays: termsDays,
  invoiceFooter: optionalText(1000),
  paymentInstructions: optionalText(1000),
  defaultBankAccountId: optional(z.uuid()),
});

export type SettingsInput = z.output<typeof settingsSchema>;

/**
 * The business settings row, created with defaults on first read.
 * INSERT ... ON CONFLICT DO NOTHING is safe when several requests read first
 * at once; Prisma's upsert here is a SELECT then INSERT, which races.
 */
export async function getSettings(db: Pick<PrismaClient, "businessSettings">): Promise<BusinessSettings> {
  await db.businessSettings.createMany({ data: [{ id: SETTINGS_ID }], skipDuplicates: true });
  return db.businessSettings.findUniqueOrThrow({ where: { id: SETTINGS_ID } });
}

/** A setting that refers to something it may not, e.g. an inactive default account. */
export class SettingsError extends Error {}

/** Save the settings and record the change in the audit log. */
export async function updateSettings(db: PrismaClient, input: SettingsInput, userId: string): Promise<BusinessSettings> {
  return db.$transaction(async (tx) => {
    if (input.defaultBankAccountId) {
      const account = await tx.bankAccount.findUnique({ where: { id: input.defaultBankAccountId } });
      if (!account || !account.isActive || !DEPOSIT_KINDS.includes(account.kind)) throw new SettingsError("Choose an active bank or cash account.");
    }
    const before = await getSettings(tx);
    const after = await tx.businessSettings.update({ where: { id: SETTINGS_ID }, data: input });
    await audit(tx, { userId, action: "update", recordType: "business_settings", recordId: String(SETTINGS_ID), before, after });
    return after;
  });
}
