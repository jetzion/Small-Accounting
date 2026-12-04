import { describe, expect, it } from "vitest";
import { sortExpenses } from "@/modules/purchases/expense-sort";

const row = (id: string, date: string, vendor: string | null, category: string, parent: string | null, account: string | null, status: string) => ({
  id,
  expenseDate: new Date(date),
  createdAt: new Date(date),
  status,
  vendor: vendor ? { name: vendor } : null,
  category: { name: category, parent: parent ? { name: parent } : null },
  bankAccount: account ? { name: account } : null,
});

const rows = [
  row("a", "2026-03-01", "zeta Supply", "Fuel", "Vehicle", "Visa", "posted"),
  row("b", "2026-03-05", null, "Office", null, null, "draft"),
  row("c", "2026-03-03", "Acme", "Advertising", null, "Checking", "void"),
  row("d", "2026-03-04", "acme", "Repairs", "Vehicle", "Checking", "posted"),
];
const ids = (list: { id: string }[]) => list.map((e) => e.id).join("");

describe("sortExpenses", () => {
  it("sorts by date, newest first by default and oldest first ascending", () => {
    expect(ids(sortExpenses(rows, { key: "date", dir: "desc" }))).toBe("bdca");
    expect(ids(sortExpenses(rows, { key: "date", dir: "asc" }))).toBe("acdb");
  });

  it("sorts vendors ignoring case, ties newest first, and no vendor last either way", () => {
    expect(ids(sortExpenses(rows, { key: "vendor", dir: "asc" }))).toBe("dcab");
    expect(ids(sortExpenses(rows, { key: "vendor", dir: "desc" }))).toBe("adcb");
  });

  it("sorts categories by the shown label, Parent > Child", () => {
    expect(ids(sortExpenses(rows, { key: "category", dir: "asc" }))).toBe("cbad");
  });

  it("sorts Paid from by account name, with Paid by owner among them", () => {
    expect(ids(sortExpenses(rows, { key: "account", dir: "asc" }))).toBe("dcba");
  });

  it("sorts by status", () => {
    expect(ids(sortExpenses(rows, { key: "status", dir: "asc" }))).toBe("bdac");
  });

  it("does not change the input", () => {
    sortExpenses(rows, { key: "vendor", dir: "asc" });
    expect(ids(rows)).toBe("abcd");
  });
});
