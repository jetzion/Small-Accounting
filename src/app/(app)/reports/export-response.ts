import { toCsv } from "@/modules/exports/csv";
import type { ReportTable } from "@/modules/exports/table";
import { toXlsx } from "@/modules/exports/xlsx";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The table as a download: an Excel workbook when `format` is "xlsx", otherwise CSV. */
export async function exportResponse(table: ReportTable, baseName: string, format: string | null): Promise<Response> {
  const xlsx = format === "xlsx";
  const body = xlsx ? new Uint8Array(await toXlsx(table)) : toCsv(table);
  return new Response(body, {
    headers: {
      "Content-Type": xlsx ? XLSX_TYPE : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${baseName}.${xlsx ? "xlsx" : "csv"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
