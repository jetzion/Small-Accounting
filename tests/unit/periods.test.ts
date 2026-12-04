import { describe, expect, it } from "vitest";
import { periodQuery, priorYear, readPeriod } from "@/modules/reporting/periods";

const today = new Date("2026-05-20");
const range = (q: Parameters<typeof readPeriod>[0]) => {
  const p = readPeriod(q, today);
  return [p.from.toISOString().slice(0, 10), p.to.toISOString().slice(0, 10), p.label];
};

describe("readPeriod", () => {
  it("defaults to the current calendar year", () => {
    expect(range({})).toEqual(["2026-01-01", "2026-12-31", "2026"]);
    expect(range({ period: "year", year: "2025" })).toEqual(["2025-01-01", "2025-12-31", "2025"]);
  });

  it("gives quarters and months their last day, including leap years", () => {
    expect(range({ period: "quarter", year: "2026", quarter: "4" })).toEqual(["2026-10-01", "2026-12-31", "Q4 2026"]);
    expect(range({ period: "quarter" })).toEqual(["2026-04-01", "2026-06-30", "Q2 2026"]);
    expect(range({ period: "month", year: "2028", month: "2" })).toEqual(["2028-02-01", "2028-02-29", "February 2028"]);
    expect(range({ period: "month" })).toEqual(["2026-05-01", "2026-05-31", "May 2026"]);
  });

  it("takes a custom range, swapping reversed ends", () => {
    expect(range({ period: "custom", from: "2026-03-10", to: "2026-02-01" })).toEqual(["2026-02-01", "2026-03-10", "Feb 1, 2026 - Mar 10, 2026"]);
  });

  it("ignores invalid values", () => {
    expect(range({ period: "decade", year: "abc" })).toEqual(["2026-01-01", "2026-12-31", "2026"]);
    expect(range({ period: "month", month: "13" })).toEqual(["2026-05-01", "2026-05-31", "May 2026"]);
    expect(range({ period: "custom", from: "2026-02-30x", to: "2026-04-01" })).toEqual(["2026-01-01", "2026-04-01", "Jan 1, 2026 - Apr 1, 2026"]);
  });
});

describe("periodQuery", () => {
  it("round-trips every kind of period", () => {
    for (const q of [{ period: "year", year: "2024" }, { period: "quarter", year: "2026", quarter: "3" }, { period: "month", year: "2026", month: "11" }, { period: "custom", from: "2026-02-01", to: "2026-03-10" }]) {
      const p = readPeriod(q, today);
      expect(readPeriod(periodQuery(p), today)).toEqual(p);
    }
  });
});

describe("priorYear", () => {
  const today = new Date("2026-12-03");
  it("is the same year, quarter, month, or range a year earlier", () => {
    const shown = (q: Record<string, string>) => {
      const p = priorYear(readPeriod(q, today));
      return [p.label, p.from.toISOString().slice(0, 10), p.to.toISOString().slice(0, 10)];
    };
    expect(shown({ period: "year", year: "2026" })).toEqual(["2025", "2025-01-01", "2025-12-31"]);
    expect(shown({ period: "quarter", year: "2026", quarter: "1" })).toEqual(["Q1 2025", "2025-01-01", "2025-03-31"]);
    expect(shown({ period: "month", year: "2028", month: "2" })).toEqual(["February 2027", "2027-02-01", "2027-02-28"]);
    expect(shown({ period: "custom", from: "2028-02-29", to: "2028-06-15" })).toEqual(["Feb 28, 2027 - Jun 15, 2027", "2027-02-28", "2027-06-15"]);
  });
});
