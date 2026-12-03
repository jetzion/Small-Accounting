import { z } from "zod";

/** Optional text: trimmed, with an empty value stored as null. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

/** Optional formatted value (email, URL, id): empty means null. */
export const optional = <T extends z.ZodType<string>>(schema: T) =>
  z
    .literal("")
    .or(schema)
    .transform((v) => v || null);

/** Payment terms in whole days, 0-365. */
export const termsDays = z.coerce.number().int("Enter whole days.").min(0).max(365, "At most 365 days.");

/** Optional payment terms: empty means "use the default". Not a union, so errors keep their own message. */
export const optionalTermsDays = z.preprocess((v) => (v === "" ? null : v), termsDays.nullable());

/** Calendar date from an <input type="date">, as UTC midnight. */
export const isoDate = z.iso.date("Enter a date.").transform((v) => new Date(v));

/** Non-negative decimal text with up to `places` decimals, e.g. "1250.50". Kept as a string for exact money. */
export const decimalText = (places: number, message: string) =>
  z.string().trim().regex(new RegExp(`^\\d{1,13}(\\.\\d{1,${places}})?$`), message);

/**
 * The submitted text fields. Actions return these so the form can show them
 * again: React resets uncontrolled fields to their defaultValue after an action.
 */
export function submittedValues(formData: FormData): Record<string, string> {
  return Object.fromEntries([...formData].filter(([key, v]) => typeof v === "string" && !key.startsWith("$ACTION")) as [string, string][]);
}

/** Void form: the date the reversal posts on, and why. */
export const voidFormSchema = z.object({
  date: isoDate,
  reason: z.string().trim().min(1, "Enter a reason for voiding.").max(500),
});
