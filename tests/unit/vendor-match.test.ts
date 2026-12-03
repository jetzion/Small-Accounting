import { describe, expect, it } from "vitest";
import { matchVendor, nameWords } from "@/modules/receipts/vendor-match";

const v = (...names: string[]) => names.map((name) => ({ name }));

describe("nameWords", () => {
  it("ignores case, punctuation, a leading 'the' and company suffixes; reads & as and", () => {
    expect(nameWords("The Home Depot, Inc.")).toEqual(["home", "depot"]);
    expect(nameWords("PAPER & INK SUPPLY CO.")).toEqual(["paper", "and", "ink", "supply"]);
    expect(nameWords("Acme Corp LLC")).toEqual(["acme"]);
    expect(nameWords("Co")).toEqual(["co"]);
  });
});

describe("matchVendor", () => {
  const vendors = v("Home Depot", "Paper and Ink Supply", "Shell", "Office Depot", "Ace");

  it("matches the same name written differently", () => {
    expect(matchVendor("PAPER & INK SUPPLY CO.", vendors)?.name).toBe("Paper and Ink Supply");
    expect(matchVendor("the home depot inc", vendors)?.name).toBe("Home Depot");
  });

  it("finds a vendor name inside a longer receipt name, by whole words", () => {
    expect(matchVendor("THE HOME DEPOT #4521", vendors)?.name).toBe("Home Depot");
    expect(matchVendor("Shell Oil 5704", vendors)?.name).toBe("Shell");
    expect(matchVendor("Shellfish Market", vendors)).toBeNull();
  });

  it("prefers the longest contained name, and gives null for a tie or no match", () => {
    expect(matchVendor("Ace Home Depot", vendors)?.name).toBe("Home Depot");
    expect(matchVendor("Home Depot", v("Home Depot", "HOME DEPOT INC"))).toBeNull();
    expect(matchVendor("Walmart", vendors)).toBeNull();
    expect(matchVendor(null, vendors)).toBeNull();
    expect(matchVendor("#123", v("Co"))).toBeNull();
  });

  it("ignores vendor names too short to match safely", () => {
    expect(matchVendor("AB Plumbing", v("AB"))).toBeNull();
  });
});
