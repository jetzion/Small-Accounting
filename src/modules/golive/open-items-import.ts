import Decimal from "decimal.js";
import { findColumn, type Table } from "@/lib/import-table";

/** Invoices that customers still owe, or bills still owed to vendors, at go-live. */
export type OpenItemKind = "invoice" | "bill";

export const OPEN_ITEM_FIELDS = ["party", "number", "date", "dueDate", "total", "paid", "category", "description"] as const;
export type OpenItemField = (typeof OPEN_ITEM_FIELDS)[number];
/** Column index for each field; null when the file has no such column. */
export type OpenItemMapping = Record<OpenItemField, number | null>;

/** Guess columns from header names. */
export function guessOpenItemMapping(header: string[]): OpenItemMapping {
  const find = (re: RegExp) => findColumn(header, re);
  return {
    party: find(/customer|vendor|client|supplier|^name$/i),
    number: find(/number|no\.?$|#/i),
    date: find(/^(invoice|bill)?\s*date$/i),
    dueDate: find(/due/i),
    total: find(/total|^amount$/i),
    paid: find(/paid/i),
    category: find(/categor/i),
    description: find(/desc|memo/i),
  };
}

export interface OpenItemContext {
  kind: OpenItemKind;
  /** Active customers (invoices) or vendors (bills). */
  parties: { id: string; name: string; termsDays: number | null }[];
  defaultTermsDays: number;
  /** Active categories, labeled "Parent > Child" for subcategories. Bills only. */
  categories: { id: string; name: string; label: string }[];
  /** Invoices: every invoice number. Bills: `vendorId/billNumber` of every bill. */
  existingNumbers: string[];
  /** Bills without a number: `vendorId/date/total`, to catch an import run twice. */
  existingUnnumbered: string[];
}

export interface PlannedOpenItem {
  line: number;
  partyId: string;
  number: string | null;
  /** YYYY-MM-DD */
  date: string;
  dueDate: string;
  /** Two decimals. */
  total: string;
  paid: string;
  categoryId: string | null;
  description: string | null;
}

export interface OpenItemPlan {
  items: PlannedOpenItem[];
  errors: { line: number; message: string }[];
}

/** YYYY-MM-DD from "2026-03-01" or US "3/1/2026"; null if not a real date. */
export function parseDate(text: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : [];
  if (!y) return null;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.getUTCMonth() === Number(m) - 1 ? date.toISOString().slice(0, 10) : null;
}

/** Non-negative amount with at most two decimals, allowing "$" and thousands commas; null otherwise. */
export function parseAmount(text: string): string | null {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d{1,13}(\.\d{1,2})?$/.test(clean) ? new Decimal(clean).toFixed(2) : null;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Check every data row and list the open items that would be created. */
export function planOpenItems(table: Table, mapping: OpenItemMapping, defaultCategoryId: string | null, ctx: OpenItemContext): OpenItemPlan {
  const cell = (row: string[], field: OpenItemField) => (mapping[field] === null ? "" : (row[mapping[field]] ?? ""));
  const partyLabel = ctx.kind === "invoice" ? "customer" : "vendor";
  const lower = (s: string) => s.toLowerCase();
  const numbers = new Map(ctx.existingNumbers.map((n) => [n, 0]));
  const unnumbered = new Map(ctx.existingUnnumbered.map((n) => [n, 0]));
  const items: PlannedOpenItem[] = [];
  const errors: OpenItemPlan["errors"] = [];

  const categoryFor = (text: string) => {
    if (!text) return ctx.categories.find((c) => c.id === defaultCategoryId)?.id;
    const byLabel = ctx.categories.filter((c) => lower(c.label) === lower(text));
    const matches = byLabel.length ? byLabel : ctx.categories.filter((c) => lower(c.name) === lower(text));
    return matches.length === 1 ? matches[0].id : undefined;
  };

  table.slice(1).forEach((row, i) => {
    const line = i + 2;
    const fail = (message: string) => errors.push({ line, message });
    if (OPEN_ITEM_FIELDS.every((f) => cell(row, f) === "")) return;

    const partyName = cell(row, "party");
    const party = ctx.parties.find((p) => lower(p.name) === lower(partyName));
    if (!party) return fail(partyName ? `No active ${partyLabel} named "${partyName}".` : `The ${partyLabel} is missing.`);

    const number = cell(row, "number") || null;
    if (ctx.kind === "invoice" && !number) return fail("The invoice number is missing.");
    if ((number?.length ?? 0) > 100) return fail("The number can be at most 100 characters.");

    const date = parseDate(cell(row, "date"));
    if (!date) return fail("Enter the date as YYYY-MM-DD or M/D/YYYY.");
    const dueText = cell(row, "dueDate");
    const dueDate = dueText ? parseDate(dueText) : addDays(date, party.termsDays ?? ctx.defaultTermsDays);
    if (!dueDate) return fail("Enter the due date as YYYY-MM-DD or M/D/YYYY.");
    if (dueDate < date) return fail("The due date is before the date.");

    const total = parseAmount(cell(row, "total"));
    if (!total || new Decimal(total).isZero()) return fail("Enter a total more than 0, e.g. 1250.00.");
    const paid = cell(row, "paid") ? parseAmount(cell(row, "paid")) : "0.00";
    if (!paid) return fail("Enter the amount already paid, e.g. 500.00, or leave it blank.");
    if (new Decimal(paid).greaterThanOrEqualTo(total)) return fail("This is fully paid; only items with a balance are imported.");

    let categoryId: string | null = null;
    if (ctx.kind === "bill") {
      const text = cell(row, "category");
      categoryId = categoryFor(text) ?? null;
      if (!categoryId) return fail(text ? `"${text}" is not one active category.` : "No category: choose a default category.");
    }

    const key = ctx.kind === "invoice" ? number! : number ? `${party.id}/${number}` : `${party.id}/${date}/${total}`;
    const seen = number ? numbers : unnumbered;
    if (seen.has(key)) {
      const where = seen.get(key) ? `line ${seen.get(key)}` : "an existing one";
      return fail(number ? `The number is already used by ${where}.` : `Same ${partyLabel}, date, and total as ${where}; add the bill number.`);
    }
    seen.set(key, line);

    items.push({ line, partyId: party.id, number, date, dueDate, total, paid, categoryId, description: cell(row, "description").slice(0, 500) || null });
  });

  return { items, errors };
}
