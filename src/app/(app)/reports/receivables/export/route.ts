import type { NextRequest } from "next/server";
import { today, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { agingTable } from "@/modules/exports/report-tables";
import { receivables } from "@/modules/reporting/aging";
import { exportResponse } from "../../export-response";

/** Open invoices as of today, as CSV, Excel, or PDF. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const now = today();
  const table = agingTable(await receivables(prisma, now), "Accounts Receivable", { doc: "Invoice", party: "Customer" }, now);
  return exportResponse(table, `accounts-receivable_${toISODate(now)}`, req.nextUrl.searchParams.get("format"));
}
