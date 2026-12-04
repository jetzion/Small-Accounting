import Link from "next/link";
import { Decimal, formatUSD } from "@/lib/money";
import type { Cell, ReportTable } from "@/modules/exports/table";

const show = (cell: Cell) => (cell instanceof Decimal ? formatUSD(cell) : (cell ?? ""));

/** A report table as the page shows it; `hrefs` (one per row) link a row's first cell to its record. */
export function ReportTableView({ table, hrefs = [], empty }: { table: ReportTable; hrefs?: (string | null)[]; empty: string }) {
  const amount = table.columns.map((_, i) => table.numberColumns?.includes(i) || table.rows.some((r) => r.cells[i] instanceof Decimal));
  const align = (i: number) => (amount[i] ? "py-2 pl-3 text-right tabular-nums" : "py-2 pr-3");
  return (
    <table className="w-full text-sm">
      <thead className="border-b text-muted-foreground">
        <tr>
          {table.columns.map((name, i) => (
            <th key={i} className={`${align(i)} font-medium ${amount[i] ? "" : "text-left"}`}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.length === 1 && (
          <tr className="border-b">
            <td colSpan={table.columns.length} className="py-2 text-muted-foreground">
              {empty}
            </td>
          </tr>
        )}
        {table.rows.map((row, r) => (
          <tr key={r} className={row.style === "total" ? "border-t-2 font-semibold" : "border-b"}>
            {row.cells.map((cell, i) => (
              <td key={i} className={align(i)}>
                {i === 0 && hrefs[r] ? (
                  <Link href={hrefs[r]} className="hover:underline">
                    {show(cell)}
                  </Link>
                ) : (
                  show(cell)
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
