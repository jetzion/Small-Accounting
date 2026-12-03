import { describe, expect, it } from "vitest";
import { formatUSD, money, splitProRata, sum, toCents } from "@/lib/money";

const strings = (values: { toFixed: (dp: number) => string }[]) => values.map((v) => v.toFixed(2));

describe("money arithmetic", () => {
  it("adds exactly where floats would drift", () => {
    expect(sum([money("0.10"), money("0.20")]).toFixed(2)).toBe("0.30");
    expect(sum([money("0.10"), money("0.20")]).equals(money("0.3"))).toBe(true);
  });

  it("rounds half away from zero to cents", () => {
    expect(toCents(money("2.345")).toFixed(2)).toBe("2.35");
    expect(toCents(money("2.344")).toFixed(2)).toBe("2.34");
    expect(toCents(money("-2.345")).toFixed(2)).toBe("-2.35");
  });
});

describe("splitProRata", () => {
  it("splits the documented bill example", () => {
    expect(strings(splitProRata(money("100"), [money("200"), money("100")]))).toEqual(["66.67", "33.33"]);
  });

  it("gives the rounding remainder to the largest part", () => {
    expect(strings(splitProRata(money("100"), [money("1"), money("3"), money("1")]))).toEqual(["20.00", "60.00", "20.00"]);
    expect(strings(splitProRata(money("100"), [money("1"), money("1"), money("1")]))).toEqual(["33.34", "33.33", "33.33"]);
    expect(strings(splitProRata(money("10"), [money("1"), money("2"), money("2"), money("2")]))).toEqual(["1.43", "2.85", "2.86", "2.86"]);
  });

  it("always adds up to the total", () => {
    const weights = ["17.13", "3.07", "250.00", "0.99", "41.41"].map(money);
    for (const total of ["0.01", "0.05", "1.00", "99.99", "123456.78"]) {
      expect(sum(splitProRata(money(total), weights)).toFixed(2)).toBe(money(total).toFixed(2));
    }
  });

  it("returns the whole total for a single part", () => {
    expect(strings(splitProRata(money("42.50"), [money("7")]))).toEqual(["42.50"]);
  });
});

describe("formatUSD", () => {
  it("formats with symbol, separators, and cents", () => {
    expect(formatUSD(money("1234.5"))).toBe("$1,234.50");
    expect(formatUSD("-0.5")).toBe("-$0.50");
  });

  it("keeps precision beyond float range", () => {
    expect(formatUSD("123456789012345.67")).toBe("$123,456,789,012,345.67");
  });
});
