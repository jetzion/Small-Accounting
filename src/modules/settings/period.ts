import { z } from "zod";
import type { BusinessSettings, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { getSettings } from "./settings";

/** A close or reopen the rules refuse. */
export class PeriodError extends Error {}

/** Close-or-reopen form: the new closing date (blank reopens everything) and why. */
export const periodSchema = z.object({
  closedThrough: z.preprocess((v) => (v === "" ? null : v), z.iso.date("Enter a date, or leave it blank to reopen all periods.").nullable()),
  reason: z.string().trim().min(1, "Enter a reason; it is kept in the audit log.").max(500),
});

export type PeriodInput = z.output<typeof periodSchema>;

/**
 * Move the closing date: later closes more, earlier or blank reopens.
 * Administrators only; the date cannot be after `today`. The settings
 * row is locked, so postings in progress finish first and later ones see the date.
 */
export async function setBooksClosedThrough(db: PrismaClient, input: PeriodInput, user: { id: string; role: string }, today: Date): Promise<BusinessSettings> {
  if (user.role !== "admin") throw new PeriodError("Only an administrator can close or reopen periods.");
  const through = input.closedThrough ? new Date(input.closedThrough) : null;
  if (through && through > today) throw new PeriodError("The closing date cannot be in the future.");
  await getSettings(db);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM business_settings WHERE id = 1 FOR UPDATE`;
    const before = await tx.businessSettings.findUniqueOrThrow({ where: { id: 1 } });
    if ((before.booksClosedThrough?.getTime() ?? null) === (through?.getTime() ?? null)) throw new PeriodError(through ? "The books are already closed through that date." : "No period is closed.");
    const after = await tx.businessSettings.update({ where: { id: 1 }, data: { booksClosedThrough: through } });
    const action = !before.booksClosedThrough || (through && through > before.booksClosedThrough) ? "close_period" : "reopen_period";
    await audit(tx, { userId: user.id, action, recordType: "business_settings", recordId: "1", before: { booksClosedThrough: before.booksClosedThrough }, after: { booksClosedThrough: through }, reason: input.reason });
    return after;
  });
}
