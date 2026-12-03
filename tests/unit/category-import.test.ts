import { describe, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/node";
import { guessMapping, ImportFileError, planImport, readTable, type ImportContext, type Mapping } from "@/modules/purchases/category-import";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

const ctx: ImportContext = {
  existing: [
    { name: "Travel", parentName: null },
    { name: "Airfare", parentName: "Travel" },
  ],
  accounts: [
    { id: "acct-ops", code: "6000", name: "Operating Expenses" },
    { id: "acct-fees", code: "6100", name: "Bank Fees" },
  ],
};
const MAP: Mapping = { name: 0, parent: 1, description: 2, account: 3 };
const plan = (rows: string[][], defaultAccountId: string | null = "acct-ops") =>
  planImport([["Name", "Parent", "Description", "Account"], ...rows], MAP, defaultAccountId, ctx);

describe("readTable", () => {
  it("reads CSV with quotes, a BOM, and blank lines, keeping line positions", async () => {
    const table = await readTable("cats.CSV", bytes('﻿Name,Parent\n"Office, supplies",\n\n Fuel , Vehicle \n'));
    expect(table).toEqual([["Name", "Parent"], ["Office, supplies", ""], [""], ["Fuel", "Vehicle"]]);
  });

  it("reads the first sheet of an xlsx file as text", async () => {
    const buffer = await writeExcelFile([["Name", "Code"], ["Software", 6000], [null, null]]).toBuffer();
    const table = await readTable("cats.xlsx", buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
    expect(table).toEqual([["Name", "Code"], ["Software", "6000"]]);
  });

  it("refuses other file types, a header-only file, and broken quotes", async () => {
    await expect(readTable("cats.xls", bytes("x"))).rejects.toThrow("Choose a .csv or .xlsx file.");
    await expect(readTable("cats.csv", bytes("Name\n"))).rejects.toThrow("at least one category");
    await expect(readTable("cats.csv", bytes('Name\n"Office\n'))).rejects.toThrow(ImportFileError);
  });
});

describe("guessMapping", () => {
  it("finds name, parent, description, and account columns", () => {
    expect(guessMapping(["Category Name", "Parent Category", "Description", "GL Account"])).toEqual(MAP);
  });

  it("reads Category + Subcategory as parent + name", () => {
    expect(guessMapping(["Category", "Subcategory", "Notes"])).toEqual({ name: 1, parent: 0, description: null, account: null });
  });
});

describe("planImport", () => {
  it("plans parents first, adds missing parents, and matches accounts by code or name", () => {
    const { categories, errors } = plan([
      ["Fuel", "Vehicle", "Gas and diesel", "6000"],
      ["Software", "", "", "bank fees"],
      ["Repairs", "Vehicle", "", ""],
      ["Hotels", "Travel", "", ""],
    ]);
    expect(errors).toEqual([]);
    expect(categories.map((c) => [c.line, c.parentName, c.name, c.ledgerAccountId])).toEqual([
      [null, null, "Vehicle", "acct-ops"],
      [3, null, "Software", "acct-fees"],
      [2, "Vehicle", "Fuel", "acct-ops"],
      [4, "Vehicle", "Repairs", "acct-ops"],
      [5, "Travel", "Hotels", "acct-ops"],
    ]);
  });

  it("reports missing names, duplicates, existing categories, and bad accounts by line", () => {
    const { errors } = plan([
      ["", "Vehicle", "", ""],
      ["Fuel", "Vehicle", "", ""],
      ["fuel", "vehicle", "", ""],
      ["Airfare", "Travel", "", ""],
      ["Meals", "", "", "6999"],
      ["Rent", "rent", "", ""],
      ["", "", "", ""],
    ]);
    expect(errors).toEqual([
      { line: 2, message: "Name is missing." },
      { line: 4, message: "Duplicate of line 3." },
      { line: 5, message: "This category already exists." },
      { line: 6, message: '"6999" is not an active expense account.' },
      { line: 7, message: "A category cannot be its own parent." },
    ]);
  });

  it("needs a default account when a row has none", () => {
    expect(plan([["Meals", "", "", ""]], null).errors).toEqual([{ line: 2, message: "No account: choose a default expense account." }]);
  });

  it("allows only two levels", () => {
    const { errors } = plan([
      ["Fuel", "Vehicle", "", ""],
      ["Diesel", "Fuel", "", ""],
      ["Seats", "Airfare", "", ""],
    ]);
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
    expect(errors[0].message).toBe('"Fuel" is a subcategory, so it cannot be a parent.');
  });
});
