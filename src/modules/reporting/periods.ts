/** Report periods: a calendar year, quarter, month, or custom range, from query values. */

export type PeriodKind = "year" | "quarter" | "month" | "custom";

export interface Period {
  kind: PeriodKind;
  year: number;
  /** 1-4, for quarters. */
  quarter: number;
  /** 1-12, for months. */
  month: number;
  /** Inclusive, UTC midnight. */
  from: Date;
  to: Date;
  label: string;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const utc = (year: number, monthIndex: number, day: number) => new Date(Date.UTC(year, monthIndex, day));
const isoDate = (text?: string) => (text && /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? new Date(text) : null);
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** Whole number from `text` within [min, max], else `fallback`. */
function intIn(text: string | undefined, min: number, max: number, fallback: number): number {
  const n = Number(text);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

/**
 * The period the query asks for. Missing or invalid values fall back to the
 * current year, quarter, or month of `today`; a custom range with its ends
 * reversed is swapped.
 */
export function readPeriod(q: { period?: string; year?: string; quarter?: string; month?: string; from?: string; to?: string }, today: Date): Period {
  const kind: PeriodKind = q.period === "quarter" || q.period === "month" || q.period === "custom" ? q.period : "year";
  const year = intIn(q.year, 1900, 2999, today.getUTCFullYear());
  const quarter = intIn(q.quarter, 1, 4, Math.floor(today.getUTCMonth() / 3) + 1);
  const month = intIn(q.month, 1, 12, today.getUTCMonth() + 1);
  const base = { kind, year, quarter, month };

  switch (kind) {
    case "quarter":
      return { ...base, from: utc(year, (quarter - 1) * 3, 1), to: utc(year, quarter * 3, 0), label: `Q${quarter} ${year}` };
    case "month":
      return { ...base, from: utc(year, month - 1, 1), to: utc(year, month, 0), label: `${MONTHS[month - 1]} ${year}` };
    case "custom": {
      const a = isoDate(q.from) ?? utc(year, 0, 1);
      const b = isoDate(q.to) ?? today;
      const [from, to] = a <= b ? [a, b] : [b, a];
      return { ...base, from, to, label: `${shortDate(from)} - ${shortDate(to)}` };
    }
    default:
      return { ...base, from: utc(year, 0, 1), to: utc(year, 11, 31), label: `${year}` };
  }
}

/** Query values that `readPeriod` reads back as `p`. */
export function periodQuery(p: Period): Record<string, string> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (p.kind === "custom") return { period: "custom", from: iso(p.from), to: iso(p.to) };
  if (p.kind === "quarter") return { period: "quarter", year: `${p.year}`, quarter: `${p.quarter}` };
  if (p.kind === "month") return { period: "month", year: `${p.year}`, month: `${p.month}` };
  return { period: "year", year: `${p.year}` };
}

/** The same period a year earlier. */
export function priorYear(p: Period): Period {
  const back = (d: Date) => new Date(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCMonth() === 1 && d.getUTCDate() === 29 ? 28 : d.getUTCDate()));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return readPeriod(p.kind === "custom" ? { period: "custom", from: iso(back(p.from)), to: iso(back(p.to)) } : { ...periodQuery(p), year: `${p.year - 1}` }, p.to);
}
