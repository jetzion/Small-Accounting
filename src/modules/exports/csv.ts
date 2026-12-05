import { Decimal } from "@/lib/money";
import { flatColumns, type Cell, type ReportTable } from "./table";

/** Characters that make a spreadsheet read a text cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** One CSV field: amounts as plain numbers, text guarded against formulas and quoted when needed. */
function field(cell: Cell): string {
  if (cell === null) return "";
  if (cell instanceof Decimal) return cell.toFixed(2);
  const text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The table as RFC 4180 CSV with a UTF-8 byte order mark, so Excel reads accents correctly. */
export function toCsv(table: ReportTable): string {
  const lines = [[table.title], [table.subtitle], [], flatColumns(table), ...table.rows.map((r) => r.cells)];
  return "\uFEFF" + lines.map((cells) => cells.map(field).join(",")).join("\r\n") + "\r\n";
}
