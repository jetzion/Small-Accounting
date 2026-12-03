import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";

/** Errors of a form with line items: document-level field errors and the first error per item row. */
export interface ItemFormErrors {
  fieldErrors?: FieldErrors;
  /** First error per item row, by row index. */
  itemErrors?: Record<number, string>;
}

/** Split Zod issues into field errors and per-row item errors. */
export function itemFormErrors(error: z.ZodError): ItemFormErrors {
  const itemErrors: Record<number, string> = {};
  for (const issue of error.issues) {
    const [field, row] = issue.path;
    if (field === "items" && typeof row === "number") itemErrors[row] ??= issue.message;
  }
  // Row errors show on their row; only document-level issues go to fieldErrors (e.g. "Add at least one item.").
  const topLevel = new z.ZodError(error.issues.filter((i) => i.path.length <= 1));
  return { fieldErrors: z.flattenError(topLevel).fieldErrors, itemErrors };
}

/** Items JSON from the form; anything unreadable counts as no items. */
export function parseItems(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    return [];
  }
}
