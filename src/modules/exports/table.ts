import type { Decimal } from "@/lib/money";

/** A report flattened into rows, the one shape every export format writes. */

/** Text, an amount in dollars, or empty. */
export type Cell = string | Decimal | null;

/** How a row reads: a section heading, a detail line under an account, or a total. */
export type RowStyle = "section" | "detail" | "total";

/** Colors an amount can be written in, as hex RGB; the same red and green the Schedule C page uses. */
export const CELL_COLORS = { red: "DC2626", green: "15803D" } as const;
export type CellColor = keyof typeof CELL_COLORS;

export interface TableRow {
  cells: Cell[];
  style?: RowStyle;
  /** Text color per cell, where one is wanted. */
  colors?: (CellColor | null)[];
}

/** A heading spanning `span` columns from index `first`. */
export interface ColumnGroup {
  label: string;
  first: number;
  span: number;
}

export interface ReportTable {
  title: string;
  /** The period or date the report covers. */
  subtitle: string;
  columns: string[];
  /** Indexes of text columns holding numbers, such as percentages, shown right-aligned like amounts. */
  numberColumns?: number[];
  /** A heading over adjacent columns, written as a second header row above them where the format allows. */
  group?: ColumnGroup;
  rows: TableRow[];
}

/** Whether column `i` sits under the table's group heading. */
export const inGroup = (table: ReportTable, i: number) => !!table.group && i >= table.group.first && i < table.group.first + table.group.span;

/** One heading per column, grouped ones prefixed with the group's label, for formats with a single header row. */
export const flatColumns = (table: ReportTable) => table.columns.map((name, i) => (inGroup(table, i) ? `${table.group!.label} ${name.toLowerCase()}` : name));
