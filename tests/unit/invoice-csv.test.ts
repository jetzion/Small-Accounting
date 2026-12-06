import { describe, expect, it } from "vitest";
import { invoiceLinesFromTable } from "@/modules/sales/invoice-csv";

const products = [
  { id: "p1", name: "Social Media", unitPrice: "42", unit: "hr" },
  { id: "p2", name: "Services", unitPrice: "50", unit: "qty" },
];

describe("invoiceLinesFromTable", () => {
  it("looks up units and unit price by product name, ignoring case", () => {
    const { lines, problems } = invoiceLinesFromTable(
      [
        ["PRODUCT/SERVICE", "DESCRIPTION", "QUANTITY", "RATE", "AMOUNT"],
        ["social media", "10/11/25 content prep", "1.5", "99", "148.50"],
        ["", "", "", "", ""],
        ["Services", "Site content", "8", "", ""],
      ],
      products,
    );
    expect(problems).toEqual([]);
    expect(lines).toEqual([
      { itemId: "p1", description: "10/11/25 content prep", quantity: "1.5", unitPrice: "42", unit: "hr" },
      { itemId: "p2", description: "Site content", quantity: "8", unitPrice: "50", unit: "qty" },
    ]);
  });

  it("keeps a line with an unknown product and reports it", () => {
    const { lines, problems } = invoiceLinesFromTable(
      [
        ["Product or service", "Description", "Quantity"],
        ["Consulting", "Advice", "2"],
      ],
      products,
    );
    expect(lines).toEqual([{ itemId: "", description: "Advice", quantity: "2", unitPrice: "", unit: "" }]);
    expect(problems).toEqual([{ line: 2, message: "No product or service named 'Consulting'." }]);
  });

  it("reports missing columns", () => {
    const { lines, problems } = invoiceLinesFromTable([["Item", "Qty"], ["a", "1"]], products);
    expect(lines).toEqual([]);
    expect(problems[0].line).toBe(0);
  });
});
