import { z } from "zod";

/** Units of measure for items and invoice lines (the ItemUnit enum). */
export const ITEM_UNITS = ["hr", "qty"] as const;
export type ItemUnitName = (typeof ITEM_UNITS)[number];

export const itemUnit = z.enum(ITEM_UNITS, "Choose hr or qty.");

/** An invoice line's unit; blank means none. */
export const optionalItemUnit = z.union([z.literal("").transform(() => null), itemUnit]).default(null);
