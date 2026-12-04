import type { NextRequest } from "next/server";
import { z } from "zod";
import { today, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { balanceSheetTable } from "@/modules/exports/report-tables";
import { balanceSheet } from "@/modules/reporting/reports";
import { exportResponse } from "../../export-response";

/** The Balance Sheet as of the query's date (default today), as CSV, Excel, or PDF. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const raw = req.nextUrl.searchParams.get("asOf");
  const asOf = raw && z.iso.date().safeParse(raw).success ? new Date(raw) : today();
  const bs = await balanceSheet(prisma, asOf);
  return exportResponse(balanceSheetTable(bs, asOf), `balance-sheet_${toISODate(asOf)}`, req.nextUrl.searchParams.get("format"));
}
