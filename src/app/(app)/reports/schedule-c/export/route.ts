import type { NextRequest } from "next/server";
import { today, toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { scheduleCTable } from "@/modules/exports/report-tables";
import { readPeriod } from "@/modules/reporting/periods";
import { scheduleC } from "@/modules/reporting/schedule-c";
import { exportResponse } from "../../export-response";

/** The Schedule C summary for the query's period, as CSV, Excel, or PDF. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const period = readPeriod(Object.fromEntries(req.nextUrl.searchParams), today());
  const table = scheduleCTable(await scheduleC(prisma, period.from, period.to), period.label);
  return exportResponse(table, `schedule-c_${toISODate(period.from)}_${toISODate(period.to)}`, req.nextUrl.searchParams.get("format"));
}
