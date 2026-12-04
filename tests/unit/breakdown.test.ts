import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { breakdown, percentChange, readView, shiftYears } from "@/modules/reporting/breakdown";

const line = (date: string, amount: string, category = "Fuel", vendor = "Shell", paidFrom = "Checking") => ({ date: new Date(date), amount: money(amount), category, vendor, paidFrom });
const shown = (b: ReturnType<typeof breakdown>) => b.groups.map((g) => `${g.name}: ${g.amount} vs ${g.prior}`);

describe("breakdown", () => {
  const current = [line("2026-01-05", "100"), line("2026-01-20", "50", "Tools", "Home Depot"), line("2026-03-02", "300", "Tools", "Home Depot", "Visa"), line("2026-03-09", "-20", "Tools", "Home Depot", "Visa")];
  const prior = [line("2025-01-10", "80"), line("2025-02-14", "40", "Meals", "No vendor")];

  it("totals each category beside last year, largest first, keeping groups found only last year", () => {
    const b = breakdown(current, prior, (l) => l.category);
    expect(shown(b)).toEqual(["Tools: 330 vs 0", "Fuel: 100 vs 80", "Meals: 0 vs 40"]);
    expect([`${b.total}`, `${b.priorTotal}`]).toEqual(["430", "120"]);
  });

  it("lines last year's months up with this year's, in month order", () => {
    expect(shown(breakdown(current, prior, "month"))).toEqual(["Jan 2026: 150 vs 80", "Feb 2026: 0 vs 40", "Mar 2026: 280 vs 0"]);
  });

  it("groups by vendor and by the account paid from", () => {
    expect(shown(breakdown(current, [], (l) => l.vendor))).toEqual(["Home Depot: 330 vs 0", "Shell: 100 vs 0"]);
    expect(shown(breakdown(current, [], (l) => l.paidFrom))).toEqual(["Visa: 280 vs 0", "Checking: 150 vs 0"]);
  });

  it("leaves out a group whose lines cancel in both periods", () => {
    expect(shown(breakdown([line("2026-01-01", "10"), line("2026-01-02", "-10")], [], (l) => l.category))).toEqual([]);
  });
});

describe("shiftYears and percentChange", () => {
  it("moves dates a year, Feb 29 to Feb 28", () => {
    expect([shiftYears(new Date("2026-03-31"), -1), shiftYears(new Date("2028-02-29"), -1)].map((d) => d.toISOString().slice(0, 10))).toEqual(["2025-03-31", "2027-02-28"]);
  });

  it("is null with nothing last year, and measured against a negative prior's size", () => {
    expect(percentChange(money("5"), money("0"))).toBeNull();
    expect(`${percentChange(money("150"), money("100"))}`).toBe("50");
    expect(`${percentChange(money("-50"), money("-100"))}`).toBe("50");
  });
});

describe("readView", () => {
  const groupings = { customer: {}, month: {} };
  it("takes a known grouping or every line, else the first grouping", () => {
    expect(["month", "lines", undefined, "nope", "toString"].map((by) => readView(groupings, by))).toEqual(["month", "lines", "customer", "customer", "customer"]);
  });
});
