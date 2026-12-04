import type { NextRequest } from "next/server";
import { today, toISODate } from "@/lib/dates";
import { getSession } from "@/lib/session";
import { breakdownReport } from "../../breakdown-report";
import { exportResponse } from "../../export-response";
import { INCOME_REPORT } from "../income-report";

/** The income report for the query's period and view, as CSV, Excel, or PDF. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { period, view, table } = await breakdownReport(INCOME_REPORT, Object.fromEntries(req.nextUrl.searchParams), today());
  return exportResponse(table, `income-by-${view}_${toISODate(period.from)}_${toISODate(period.to)}`, req.nextUrl.searchParams.get("format"));
}
