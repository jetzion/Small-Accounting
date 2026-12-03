import { describe, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/node";
import { ImportFileError, readTable } from "@/lib/import-table";

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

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


  it("reads xlsx date cells as calendar dates, not local times", async () => {
    const buffer = await writeExcelFile([
      [{ value: "Date" }],
      [{ value: new Date("2026-03-01T00:00:00Z"), format: "mm/dd/yyyy" }],
    ]).toBuffer();
    const table = await readTable("open.xlsx", buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
    expect(table).toEqual([["Date"], ["2026-03-01"]]);
  });

  it("refuses other file types, a header-only file, and broken quotes", async () => {
    await expect(readTable("cats.xls", bytes("x"))).rejects.toThrow("Choose a .csv or .xlsx file.");
    await expect(readTable("cats.csv", bytes("Name\n"))).rejects.toThrow("at least one data row");
    await expect(readTable("cats.csv", bytes('Name\n"Office\n'))).rejects.toThrow(ImportFileError);
  });
});
