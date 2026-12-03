import { describe, expect, it } from "vitest";
import {
  guessOpenItemMapping,
  parseAmount,
  parseDate,
  planOpenItems,
  type OpenItemContext,
  type OpenItemMapping,
} from "@/modules/golive/open-items-import";

const invoiceCtx: OpenItemContext = {
  kind: "invoice",
  parties: [
    { id: "c-acme", name: "Acme", termsDays: 15 },
    { id: "c-beta", name: "Beta LLC", termsDays: null },
  ],
  defaultTermsDays: 30,
  categories: [],
  existingNumbers: ["1001"],
  existingUnnumbered: [],
};

const billCtx: OpenItemContext = {
  kind: "bill",
  parties: [{ id: "v-od", name: "Office Depot", termsDays: null }],
  defaultTermsDays: 30,
  categories: [
    { id: "cat-supplies", name: "Supplies", label: "Supplies" },
    { id: "cat-air", name: "Airfare", label: "Travel > Airfare" },
    { id: "cat-fuel-a", name: "Fuel", label: "Vehicle > Fuel" },
    { id: "cat-fuel-b", name: "Fuel", label: "Equipment > Fuel" },
  ],
  existingNumbers: ["v-od/OD-1"],
  existingUnnumbered: ["v-od/2026-02-01/90.00"],
};

const HEADER = ["Name", "Number", "Date", "Due", "Total", "Paid", "Category", "Description"];
const MAP: OpenItemMapping = { party: 0, number: 1, date: 2, dueDate: 3, total: 4, paid: 5, category: 6, description: 7 };
const invoices = (...rows: string[][]) => planOpenItems([HEADER, ...rows], MAP, null, invoiceCtx);
const bills = (rows: string[][], defaultCategoryId: string | null = null) => planOpenItems([HEADER, ...rows], MAP, defaultCategoryId, billCtx);
const errorsOf = (plan: { errors: { line: number; message: string }[] }) => plan.errors.map((e) => `${e.line}: ${e.message}`);

describe("parsing", () => {
  it("reads ISO and US dates, rejecting impossible ones", () => {
    expect([parseDate("2026-03-01"), parseDate("3/1/2026"), parseDate("2026-2-30"), parseDate("03/01/26")]).toEqual(["2026-03-01", "2026-03-01", null, null]);
  });

  it("reads amounts with $ and commas, at most two decimals, not negative", () => {
    expect([parseAmount("$1,250.5"), parseAmount("0"), parseAmount("1.005"), parseAmount("-5"), parseAmount("")]).toEqual(["1250.50", "0.00", null, null, null]);
  });

  it("guesses columns from typical headers", () => {
    expect(guessOpenItemMapping(["Customer", "Invoice #", "Invoice date", "Due date", "Total", "Amount paid", "Memo"])).toEqual({
      party: 0, number: 1, date: 2, dueDate: 3, total: 4, paid: 5, category: null, description: 6,
    });
  });
});

describe("planOpenItems: invoices", () => {
  it("plans rows, filling the due date from the customer's terms or the default", () => {
    const plan = invoices(["acme", "1002", "2026-03-01", "", "$1,000", "250", "", "Web design"], ["Beta LLC", "1003", "3/5/2026", "", "80", "", "", ""]);
    expect(plan.errors).toEqual([]);
    expect(plan.items).toEqual([
      { line: 2, partyId: "c-acme", number: "1002", date: "2026-03-01", dueDate: "2026-03-16", total: "1000.00", paid: "250.00", categoryId: null, description: "Web design" },
      { line: 3, partyId: "c-beta", number: "1003", date: "2026-03-05", dueDate: "2026-04-04", total: "80.00", paid: "0.00", categoryId: null, description: null },
    ]);
  });

  it("reports each problem on its line and skips blank rows", () => {
    const plan = invoices(
      ["Zeta", "2001", "2026-03-01", "", "10", "", "", ""],
      ["Acme", "", "2026-03-01", "", "10", "", "", ""],
      ["Acme", "2002", "March 1", "", "10", "", "", ""],
      ["Acme", "2003", "2026-03-10", "2026-03-01", "10", "", "", ""],
      ["Acme", "2004", "2026-03-01", "", "0", "", "", ""],
      ["Acme", "2005", "2026-03-01", "", "10", "10", "", ""],
      ["", "", "", "", "", "", "", ""],
      ["Acme", "1001", "2026-03-01", "", "10", "", "", ""],
      ["Acme", "2006", "2026-03-01", "", "10", "", "", ""],
      ["Acme", "2006", "2026-03-01", "", "10", "", "", ""],
    );
    expect(errorsOf(plan)).toEqual([
      '2: No active customer named "Zeta".',
      "3: The invoice number is missing.",
      "4: Enter the date as YYYY-MM-DD or M/D/YYYY.",
      "5: The due date is before the date.",
      "6: Enter a total more than 0, e.g. 1250.00.",
      "7: This is fully paid; only items with a balance are imported.",
      "9: The number is already used by an existing one.",
      "11: The number is already used by line 10.",
    ]);
    expect(plan.items.map((i) => i.line)).toEqual([10]);
  });
});

describe("planOpenItems: bills", () => {
  it("matches categories by label or by a unique name, else uses the default", () => {
    const plan = bills(
      [
        ["Office Depot", "OD-2", "2026-03-01", "", "100", "", "travel > airfare", ""],
        ["Office Depot", "OD-3", "2026-03-01", "", "100", "", "supplies", ""],
        ["Office Depot", "OD-4", "2026-03-01", "", "100", "", "", ""],
        ["Office Depot", "OD-5", "2026-03-01", "", "100", "", "Fuel", ""],
      ],
      "cat-supplies",
    );
    expect(plan.items.map((i) => i.categoryId)).toEqual(["cat-air", "cat-supplies", "cat-supplies"]);
    expect(errorsOf(plan)).toEqual(['5: "Fuel" is not one active category.']);
  });

  it("needs a category when there is no default; numbers are per vendor and optional", () => {
    expect(errorsOf(bills([["Office Depot", "OD-9", "2026-03-01", "", "100", "", "", ""]]))).toEqual(["2: No category: choose a default category."]);
    const plan = bills([
      ["Office Depot", "OD-1", "2026-03-01", "", "100", "", "Supplies", ""],
      ["Office Depot", "", "2026-03-01", "", "100", "", "Supplies", ""],
      ["Office Depot", "", "2026-03-01", "", "100", "", "Supplies", ""],
      ["Office Depot", "", "2026-02-01", "", "90", "", "Supplies", ""],
    ]);
    expect(errorsOf(plan)).toEqual([
      "2: The number is already used by an existing one.",
      "4: Same vendor, date, and total as line 3; add the bill number.",
      "5: Same vendor, date, and total as an existing one; add the bill number.",
    ]);
    expect(plan.items.map((i) => [i.line, i.number])).toEqual([[3, null]]);
  });
});
