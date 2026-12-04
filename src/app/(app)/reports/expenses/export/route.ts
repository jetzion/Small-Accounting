import type { NextRequest } from "next/server";
import { today, toISODate } from "@/lib/dates";
import { getSession } from "@/lib/session";
import { breakdownReport } from "../../breakdown-report";
import { exportResponse } from "../../export-response";
import { EXPENSE_REPORT } from "../expense-report";

/** The expense report for the query's period and view, as CSV, Excel, or PDF. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { period, view, table } = await breakdownReport(EXPENSE_REPORT, Object.fromEntries(req.nextUrl.searchParams), today());
  return exportResponse(table, `expenses-by-${view}_${toISODate(period.from)}_${toISODate(period.to)}`, req.nextUrl.searchParams.get("format"));
}
