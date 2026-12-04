import { toCsv } from "@/modules/exports/csv";
import type { ReportTable } from "@/modules/exports/table";

/** The table as a CSV download named `${baseName}.csv`. */
export function exportResponse(table: ReportTable, baseName: string): Response {
  return new Response(toCsv(table), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${baseName}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
