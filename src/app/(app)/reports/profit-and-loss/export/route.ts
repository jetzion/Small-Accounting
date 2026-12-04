import type { NextRequest } from "next/server";
import { today, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { profitAndLossTable } from "@/modules/exports/report-tables";
import { readPeriod } from "@/modules/reporting/periods";
import { profitAndLoss } from "@/modules/reporting/reports";
import { exportResponse } from "../../export-response";

/** The P&L for the period in the query, as CSV, Excel, or PDF. Checks the session itself: the proxy only redirects pages. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const period = readPeriod(Object.fromEntries(req.nextUrl.searchParams), today());
  const pl = await profitAndLoss(prisma, period.from, period.to);
  return exportResponse(profitAndLossTable(pl, period.label), `profit-and-loss_${toISODate(period.from)}_${toISODate(period.to)}`, req.nextUrl.searchParams.get("format"));
}
