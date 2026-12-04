import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { breakdownTable } from "@/modules/exports/report-tables";
import type { ReportTable } from "@/modules/exports/table";
import { breakdown, readView, type Dated, type GroupBy } from "@/modules/reporting/breakdown";
import { priorYear, readPeriod, type Period } from "@/modules/reporting/periods";

type Line = Dated & { href: string | null };

/** A report of ledger lines that can be grouped several ways or listed one by one. */
export interface BreakdownSpec<L extends Line> {
  title: string;
  /** View name to column heading and grouping; the first is the default. */
  groupings: Record<string, { label: string; by: GroupBy<L> }>;
  load: (db: PrismaClient, from: Date, to: Date) => Promise<L[]>;
  linesTable: (lines: L[], periodLabel: string) => ReportTable;
}

export interface BreakdownReport {
  period: Period;
  /** A grouping name, or "lines" for every line. */
  view: string;
  table: ReportTable;
  /** Record link per table row, for the every-line view. */
  hrefs: (string | null)[];
}

/** Links for the views: each grouping, then every line. */
export const viewLinks = (spec: { groupings: Record<string, { label: string }> }): [view: string, label: string][] => [
  ...Object.entries(spec.groupings).map(([view, g]): [string, string] => [view, `By ${g.label.toLowerCase()}`]),
  ["lines", "Every line"],
];

/** The report for a query: grouped beside the same period last year, or every line with links to its records. */
export async function breakdownReport<L extends Line>(spec: BreakdownSpec<L>, query: Record<string, string | undefined>, today: Date): Promise<BreakdownReport> {
  const period = readPeriod(query, today);
  const view = readView(spec.groupings, query.by);
  if (view === "lines") {
    const lines = await spec.load(prisma, period.from, period.to);
    return { period, view, table: spec.linesTable(lines, period.label), hrefs: [...lines.map((l) => l.href), null] };
  }
  const prior = priorYear(period);
  const [current, before] = await Promise.all([spec.load(prisma, period.from, period.to), spec.load(prisma, prior.from, prior.to)]);
  const { label, by } = spec.groupings[view];
  return { period, view, table: breakdownTable(spec.title, breakdown(current, before, by), label, { period: period.label, prior: prior.label }), hrefs: [] };
}
