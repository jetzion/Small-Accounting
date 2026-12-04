import { paidFromName } from "./paid-by-owner";

export const SORT_KEYS = ["date", "vendor", "category", "account", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";
export interface ExpenseSort {
  key: SortKey;
  dir: SortDir;
}

/** Newest first, the list's order when no sort is chosen. */
export const DEFAULT_SORT: ExpenseSort = { key: "date", dir: "desc" };

/** The fields of a listed expense that sorting reads. */
export interface SortableExpense {
  expenseDate: Date;
  createdAt: Date;
  status: string;
  vendor: { name: string } | null;
  category: { name: string; parent: { name: string } | null };
  bankAccount: { name: string } | null;
}

/** The category as shown in the list: "Parent > Child" for a subcategory. */
export const categoryLabel = (c: SortableExpense["category"]) => (c.parent ? `${c.parent.name} > ${c.name}` : c.name);

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** The text a column shows, which is what it sorts by. */
const label: Record<Exclude<SortKey, "date">, (e: SortableExpense) => string> = {
  vendor: (e) => e.vendor?.name ?? "",
  category: (e) => categoryLabel(e.category),
  account: (e) => paidFromName(e.bankAccount),
  status: (e) => e.status,
};

/**
 * Sort expenses by one column. Expenses without a vendor go last either way.
 * Ties are broken by date, newest first.
 */
export function sortExpenses<T extends SortableExpense>(rows: T[], { key, dir }: ExpenseSort): T[] {
  const sign = dir === "asc" ? 1 : -1;
  const newest = (a: T, b: T) => b.expenseDate.getTime() - a.expenseDate.getTime() || b.createdAt.getTime() - a.createdAt.getTime();
  if (key === "date") return rows.toSorted((a, b) => -sign * newest(a, b));
  const text = label[key];
  return rows.toSorted((a, b) => {
    const [x, y] = [text(a), text(b)];
    if (!x !== !y) return x ? -1 : 1;
    return sign * collator.compare(x, y) || newest(a, b);
  });
}
