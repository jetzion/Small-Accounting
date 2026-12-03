import { findColumn, type Table } from "@/lib/import-table";

export const IMPORT_FIELDS = ["name", "parent", "description", "account"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Column index for each field; null when the file has no such column. */
export type Mapping = Record<ImportField, number | null>;

/** Guess columns from header names. "Category" + "Subcategory" means parent + name. */
export function guessMapping(header: string[]): Mapping {
  const find = (re: RegExp) => findColumn(header, re);
  const sub = find(/^sub[\s_-]?categor/i);
  if (sub !== null) {
    return { name: sub, parent: find(/^categor/i), description: find(/desc/i), account: find(/account|^gl|code/i) };
  }
  return {
    name: find(/^(category\s*name|category|name)$/i) ?? 0,
    parent: find(/parent/i),
    description: find(/desc/i),
    account: find(/account|^gl|code/i),
  };
}

export interface ImportContext {
  /** Every existing category, active or not. */
  existing: { name: string; parentName: string | null }[];
  /** Active expense accounts a category may map to. */
  accounts: { id: string; code: string; name: string }[];
}

export interface PlannedCategory {
  /** File line, or null for a parent added because children name it. */
  line: number | null;
  name: string;
  parentName: string | null;
  description: string | null;
  ledgerAccountId: string;
}

export interface ImportPlan {
  /** Parents before children. */
  categories: PlannedCategory[];
  errors: { line: number; message: string }[];
}

const key = (parent: string | null, name: string) => `${(parent ?? "").toLowerCase()}/${name.toLowerCase()}`;

/**
 * Check every data row and list what would be created. Line numbers count from the
 * file's first line; `hasHeader` false means row 0 is a blank added header. Parents named only
 * as a parent are added, mapped to their first child's account.
 */
export function planImport(table: Table, mapping: Mapping, defaultAccountId: string | null, ctx: ImportContext, hasHeader = true): ImportPlan {
  const cell = (row: string[], field: ImportField) => (mapping[field] === null ? "" : (row[mapping[field]] ?? ""));
  const accountFor = (text: string) =>
    ctx.accounts.find((a) => a.code === text || a.name.toLowerCase() === text.toLowerCase())?.id;
  const fallback = ctx.accounts.find((a) => a.id === defaultAccountId)?.id;
  const existing = new Set(ctx.existing.map((c) => key(c.parentName, c.name)));
  const existingChildren = new Set(ctx.existing.filter((c) => c.parentName).map((c) => c.name.toLowerCase()));

  const rows: PlannedCategory[] = [];
  const errors: ImportPlan["errors"] = [];
  const seen = new Map<string, number>();

  table.slice(1).forEach((row, i) => {
    const line = i + (hasHeader ? 2 : 1);
    const fail = (message: string) => errors.push({ line, message });
    if (IMPORT_FIELDS.every((f) => cell(row, f) === "")) return;

    const name = cell(row, "name");
    const parentName = cell(row, "parent") || null;
    const accountText = cell(row, "account");
    if (!name) return fail("Name is missing.");
    if (name.length > 200 || (parentName?.length ?? 0) > 200) return fail("Names can be at most 200 characters.");
    if (parentName && parentName.toLowerCase() === name.toLowerCase()) return fail("A category cannot be its own parent.");
    const ledgerAccountId = accountText ? accountFor(accountText) : fallback;
    if (!ledgerAccountId) {
      return fail(accountText ? `"${accountText}" is not an active expense account.` : "No account: choose a default expense account.");
    }
    const k = key(parentName, name);
    if (seen.has(k)) return fail(`Duplicate of line ${seen.get(k)}.`);
    if (existing.has(k)) return fail("This category already exists.");
    seen.set(k, line);
    rows.push({ line, name, parentName, description: cell(row, "description").slice(0, 1000) || null, ledgerAccountId });
  });

  // Two levels only: a parent cannot itself have a parent.
  const childNames = new Set([...rows.filter((r) => r.parentName).map((r) => r.name.toLowerCase()), ...existingChildren]);
  for (const r of rows) {
    if (r.parentName && childNames.has(r.parentName.toLowerCase())) {
      errors.push({ line: r.line!, message: `"${r.parentName}" is a subcategory, so it cannot be a parent.` });
    }
  }

  const parents: PlannedCategory[] = [];
  for (const r of rows) {
    if (r.parentName && !seen.has(key(null, r.parentName)) && !existing.has(key(null, r.parentName))) {
      parents.push({ line: null, name: r.parentName, parentName: null, description: null, ledgerAccountId: r.ledgerAccountId });
      seen.set(key(null, r.parentName), 0);
    }
  }

  errors.sort((a, b) => a.line - b.line);
  const topLevel = [...parents, ...rows.filter((r) => !r.parentName)];
  return { categories: [...topLevel, ...rows.filter((r) => r.parentName)], errors };
}
