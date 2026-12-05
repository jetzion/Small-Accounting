import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { toXlsx } from "@/modules/exports/xlsx";

async function readBack(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook.worksheets[0];
}

describe("toXlsx", () => {
  it("writes the title, a frozen header, amounts as formatted numbers, and bold sections and totals", async () => {
    const sheet = await readBack(
      await toXlsx({
        title: "Profit & Loss (cash basis)",
        subtitle: "2026",
        columns: ["Account", "Amount"],
        rows: [
          { cells: ["Income", null], style: "section" },
          { cells: ["=Sales", money("1234.56")] },
          { cells: ["Net income", money("-0.10")], style: "total" },
        ],
      }),
    );
    expect(sheet.name).toBe("Profit & Loss (cash basis)");
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect([1, 2, 4].map((r) => sheet.getRow(r).getCell(1).value)).toEqual(["Profit & Loss (cash basis)", "2026", "Account"]);
    expect(sheet.getRow(5).font?.bold).toBe(true);
    const sales = sheet.getRow(6);
    expect([sales.getCell(1).value, sales.getCell(2).value, sales.getCell(2).numFmt]).toEqual(["=Sales", 1234.56, "#,##0.00;[Red]-#,##0.00"]);
    expect(sales.getCell(1).formula).toBeUndefined();
    expect(sales.font?.bold).toBeFalsy();
    expect([sheet.getRow(7).getCell(2).value, sheet.getRow(7).font?.bold]).toEqual([-0.1, true]);
  });

  it("keeps a sheet name within Excel's 31 characters", async () => {
    const sheet = await readBack(await toXlsx({ title: "A".repeat(40), subtitle: "", columns: ["X"], rows: [] }));
    expect(sheet.name).toBe("A".repeat(31));
  });

  it("writes cell colors, keeping a total row bold", async () => {
    const sheet = await readBack(
      await toXlsx({
        title: "Schedule C",
        subtitle: "2026",
        columns: ["Category", "Expenses", "Income"],
        rows: [
          { cells: ["Utilities", money("10"), null], colors: [null, "red", "green"] },
          { cells: ["Totals", money("10"), money("20")], style: "total", colors: [null, "red", "green"] },
        ],
      }),
    );
    const [row, totals] = [sheet.getRow(5), sheet.getRow(6)];
    expect([row.getCell(1).font?.color, row.getCell(2).font?.color?.argb]).toEqual([undefined, "FFDC2626"]);
    expect([totals.getCell(2).font?.color?.argb, totals.getCell(3).font?.color?.argb, totals.getCell(3).font?.bold]).toEqual(["FFDC2626", "FF15803D", true]);
  });

  it("writes a column group as a merged, centered heading over its columns, with their names beneath and both header rows frozen", async () => {
    const sheet = await readBack(
      await toXlsx({
        title: "Schedule C",
        subtitle: "2026",
        columns: ["Category", "Company", "Owner", "Total"],
        group: { label: "Paid by", first: 1, span: 2 },
        rows: [{ cells: ["Utilities", money("1"), money("2"), money("3")] }],
      }),
    );
    const [top, under] = [sheet.getRow(4), sheet.getRow(5)];
    expect([1, 2, 3, 4].map((c) => top.getCell(c).value)).toEqual(["Category", "Paid by", "Paid by", "Total"]);
    expect(top.getCell(3).isMerged).toBe(true);
    expect(top.getCell(2).alignment).toEqual({ horizontal: "center" });
    expect([1, 2, 3, 4].map((c) => under.getCell(c).value)).toEqual([null, "Company", "Owner", null]);
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 5 });
    expect(sheet.getRow(6).getCell(1).value).toBe("Utilities");
  });
});
