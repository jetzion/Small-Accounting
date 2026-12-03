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
