import { findColumn, type ImportProblem, type Table } from "@/lib/import-table";

/** A product or service the CSV's names are looked up in. */
export interface CsvProduct {
  id: string;
  name: string;
  unitPrice: string;
  unit: string;
}

/** An invoice line read from one CSV row. */
export interface CsvLine {
  itemId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  unit: string;
}

/**
 * Invoice lines from a table with 'Product or service', 'Description' and 'Quantity' columns.
 * Units and unit price come from the product of that name; an unknown name gives a line
 * without them, and a problem.
 */
export function invoiceLinesFromTable(table: Table, products: CsvProduct[]): { lines: CsvLine[]; problems: ImportProblem[] } {
  const [header, ...rows] = table;
  const productCol = findColumn(header, /^product\s*(or|\/)\s*service$/i);
  const descriptionCol = findColumn(header, /^description$/i);
  const quantityCol = findColumn(header, /^quantity$/i);
  if (productCol === null || descriptionCol === null || quantityCol === null) {
    return { lines: [], problems: [{ line: 0, message: "The file needs 'Product or service', 'Description' and 'Quantity' columns." }] };
  }

  const byName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p]));
  const lines: CsvLine[] = [];
  const problems: ImportProblem[] = [];
  rows.forEach((row, i) => {
    if (row.every((cell) => cell === "")) return;
    const name = row[productCol] ?? "";
    const product = byName.get(name.toLowerCase());
    if (!product) problems.push({ line: i + 2, message: `No product or service named '${name}'.` });
    lines.push({
      itemId: product?.id ?? "",
      description: row[descriptionCol] ?? "",
      quantity: row[quantityCol] ?? "",
      unitPrice: product?.unitPrice ?? "",
      unit: product?.unit ?? "",
    });
  });
  return { lines, problems };
}
