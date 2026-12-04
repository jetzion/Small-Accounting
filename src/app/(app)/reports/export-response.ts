import { formatDate, today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { toCsv } from "@/modules/exports/csv";
import { toPdf } from "@/modules/exports/pdf";
import type { ReportTable } from "@/modules/exports/table";
import { toXlsx } from "@/modules/exports/xlsx";
import { getSettings } from "@/modules/settings/settings";

const TYPES = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};
type Format = keyof typeof TYPES;

async function render(table: ReportTable, format: Format): Promise<string | Uint8Array<ArrayBuffer>> {
  if (format === "xlsx") return new Uint8Array(await toXlsx(table));
  if (format === "pdf") return new Uint8Array(await toPdf(table, (await getSettings(prisma)).legalName, formatDate(today())));
  return toCsv(table);
}

/** The table as a download in `format` ("xlsx" or "pdf"; anything else is CSV), named `${baseName}.${format}`. */
export async function exportResponse(table: ReportTable, baseName: string, requested: string | null): Promise<Response> {
  const format: Format = requested === "xlsx" || requested === "pdf" ? requested : "csv";
  return new Response(await render(table, format), {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `attachment; filename="${baseName}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
