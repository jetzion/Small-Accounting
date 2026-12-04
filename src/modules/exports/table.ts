import type { Decimal } from "@/lib/money";

/** A report flattened into rows, the one shape every export format writes. */

/** Text, an amount in dollars, or empty. */
export type Cell = string | Decimal | null;

/** How a row reads: a section heading, a detail line under an account, or a total. */
export type RowStyle = "section" | "detail" | "total";

export interface TableRow {
  cells: Cell[];
  style?: RowStyle;
}

export interface ReportTable {
  title: string;
  /** The period or date the report covers. */
  subtitle: string;
  columns: string[];
  /** Indexes of text columns holding numbers, such as percentages, shown right-aligned like amounts. */
  numberColumns?: number[];
  rows: TableRow[];
}
