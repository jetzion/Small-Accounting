import { Decimal, sum } from "@/lib/money";

/** Totals grouped one way, each beside the same period a year earlier. */

export interface Dated {
  date: Date;
  amount: Decimal;
}

/** Calendar months, or a group name read from each line. */
export type GroupBy<L> = "month" | ((line: L) => string);

export interface GroupTotal {
  name: string;
  amount: Decimal;
  /** The same group in the same period a year earlier. */
  prior: Decimal;
}

export interface Breakdown {
  groups: GroupTotal[];
  total: Decimal;
  priorTotal: Decimal;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `date` moved by whole years; Feb 29 becomes Feb 28. */
export function shiftYears(date: Date, years: number): Date {
  const shifted = new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), date.getUTCDate()));
  return shifted.getUTCMonth() === date.getUTCMonth() ? shifted : new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth() + 1, 0));
}

/** Sortable key and label of a line's group. Prior-year lines are keyed as if a year later, so months line up. */
function groupOf<L extends Dated>(line: L, by: GroupBy<L>, yearsLater: number): [key: string, name: string] {
  if (by !== "month") {
    const name = by(line);
    return [name, name];
  }
  const d = shiftYears(line.date, yearsLater);
  return [`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`];
}

/** Current and prior-year lines grouped by `by`: months in order, other groups largest first. Groups with nothing in either period are left out. */
export function breakdown<L extends Dated>(current: L[], prior: L[], by: GroupBy<L>): Breakdown {
  const groups = new Map<string, GroupTotal>();
  const add = (line: L, yearsLater: number, field: "amount" | "prior") => {
    const [key, name] = groupOf(line, by, yearsLater);
    const g = groups.get(key) ?? { name, amount: new Decimal(0), prior: new Decimal(0) };
    g[field] = g[field].plus(line.amount);
    groups.set(key, g);
  };
  for (const line of current) add(line, 0, "amount");
  for (const line of prior) add(line, 1, "prior");
  const kept = [...groups.entries()].filter(([, g]) => !g.amount.isZero() || !g.prior.isZero());
  kept.sort(([ka, a], [kb, b]) => (by === "month" ? ka.localeCompare(kb) : b.amount.comparedTo(a.amount) || a.name.localeCompare(b.name)));
  return { groups: kept.map(([, g]) => g), total: sum(current.map((l) => l.amount)), priorTotal: sum(prior.map((l) => l.amount)) };
}

/** Change from the prior amount as a percentage, or null when there was nothing before. */
export const percentChange = (amount: Decimal, prior: Decimal) => (prior.isZero() ? null : amount.minus(prior).div(prior.abs()).times(100));

/** The view a query asks for: a grouping's name or "lines"; the first grouping when missing or unknown. */
export function readView(groupings: object, by: string | undefined): string {
  return by === "lines" || (by !== undefined && Object.hasOwn(groupings, by)) ? by : Object.keys(groupings)[0];
}
