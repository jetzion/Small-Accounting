import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { summarizeScheduleC } from "@/modules/reporting/schedule-c";

const line = (category: string, amount: string, paidFrom = "Checking") => ({ category, amount: money(amount), paidFrom });

describe("summarizeScheduleC", () => {
  const s = summarizeScheduleC(
    [
      line("Utilities", "1850.50"),
      line("Utilities", "1850.50", "Paid by owner"),
      line("Bank Fees", "500", "Paid by owner"),
      line("Office Supplies > Paper", "1253.87", "Visa"),
      line("Office Supplies > Paper", "-3.87", "Visa"),
      line("Advertising", "40"),
      line("Advertising", "-40"),
      line("Uncategorized", "10"),
    ],
    money("13302"),
  );

  it("rolls children up to their top-level category, splits business from owner, and leaves out categories netting to zero", () => {
    expect(s.rows.map((r) => `${r.category}: ${r.business} / ${r.owner}`)).toEqual(["Bank Fees: 0 / 500", "Office Supplies: 1250 / 0", "Uncategorized: 10 / 0", "Utilities: 1850.5 / 1850.5"]);
  });

  it("totals both expense columns together and nets income against them", () => {
    expect([`${s.totalBusiness}`, `${s.totalOwner}`, `${s.totalExpenses}`, `${s.income}`, `${s.net}`]).toEqual(["3110.5", "2350.5", "5461", "13302", "7841"]);
  });
});
