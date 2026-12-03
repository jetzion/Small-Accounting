import Papa from "papaparse";
import { readSheet } from "read-excel-file/universal";

/** Rows of trimmed cell text, line 1 first. Runs in the browser and on the server. */
export type Table = string[][];

export const MAX_ROWS = 2000;

export class ImportFileError extends Error {}

/** Cell text. Spreadsheet dates arrive as UTC midnight and become YYYY-MM-DD. */
function cellText(cell: unknown): string {
  if (cell == null) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).trim();
}

/** Read a .csv file, or the first sheet of an .xlsx file. Row positions match the file's lines. */
export async function readTable(fileName: string, bytes: ArrayBuffer): Promise<Table> {
  const name = fileName.toLowerCase();
  let raw: unknown[][];
  if (name.endsWith(".xlsx")) {
    raw = await readSheet(bytes);
  } else if (name.endsWith(".csv")) {
    const parsed = Papa.parse<string[]>(new TextDecoder().decode(bytes));
    const problem = parsed.errors.find((e) => e.type === "Quotes");
    if (problem) throw new ImportFileError(`Line ${(problem.row ?? 0) + 1}: ${problem.message}`);
    raw = parsed.data;
  } else {
    throw new ImportFileError("Choose a .csv or .xlsx file.");
  }
  const table = raw.map((row) => row.map(cellText));
  while (table.length && table.at(-1)!.every((c) => c === "")) table.pop();
  if (table.length < 2) throw new ImportFileError("The file needs a header row and at least one data row.");
  if (table.length > MAX_ROWS + 1) throw new ImportFileError(`The file has more than ${MAX_ROWS} rows.`);
  return table;
}

/** Index of the first header matching `re`, or null. */
export function findColumn(header: string[], re: RegExp): number | null {
  const i = header.findIndex((h) => re.test(h.trim()));
  return i === -1 ? null : i;
}

/** A problem found on one line of a file (line 0: the file as a whole). */
export interface ImportProblem {
  line: number;
  message: string;
}

/** A file read without a header row: add a blank one, so row 0 is still the header. */
export const withBlankHeader = (rows: Table): Table => [rows[0].map(() => ""), ...rows];
