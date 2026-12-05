import ExcelJS from "exceljs";
import { Decimal } from "@/lib/money";
import { CELL_COLORS, inGroup, type Cell, type ReportTable } from "./table";

const MONEY_FORMAT = "#,##0.00;[Red]-#,##0.00";

/** Amounts become numbers (exact for cents), so totals can be summed in the sheet. */
const value = (cell: Cell) => (cell instanceof Decimal ? cell.toNumber() : cell);

/** Display width of a cell, for sizing its column. */
const width = (cell: Cell) => (cell instanceof Decimal ? cell.toFixed(2).length + 4 : (cell ?? "").length);

/**
 * Header rows: the column names, or with a group, the ungrouped names and the group's label merged and centered over its
 * columns, then the grouped names beneath. Returns how many rows were added.
 */
function addHeader(sheet: ExcelJS.Worksheet, table: ReportTable): number {
  const { group } = table;
  if (!group) {
    sheet.addRow(table.columns).font = { bold: true };
    return 1;
  }
  const top = sheet.addRow(table.columns.map((name, i) => (i === group.first ? group.label : inGroup(table, i) ? null : name)));
  const under = sheet.addRow(table.columns.map((name, i) => (inGroup(table, i) ? name : null)));
  top.font = under.font = { bold: true };
  under.eachCell((c) => (c.alignment = { horizontal: "right" }));
  sheet.mergeCells(top.number, group.first + 1, top.number, group.first + group.span);
  const label = top.getCell(group.first + 1);
  label.alignment = { horizontal: "center" };
  label.border = { bottom: { style: "thin" } };
  return 2;
}

/** The table as one worksheet: title, subtitle, frozen header rows, money-formatted amounts, bold sections and totals, and any cell colors. */
export async function toXlsx(table: ReportTable): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(table.title.slice(0, 31));
  sheet.addRow([table.title]).font = { bold: true, size: 14 };
  sheet.addRow([table.subtitle]);
  sheet.addRow([]);
  sheet.views = [{ state: "frozen", ySplit: 3 + addHeader(sheet, table) }];

  for (const row of table.rows) {
    const added = sheet.addRow(row.cells.map(value));
    row.cells.forEach((cell, i) => {
      if (cell instanceof Decimal) added.getCell(i + 1).numFmt = MONEY_FORMAT;
      if (table.numberColumns?.includes(i)) added.getCell(i + 1).alignment = { horizontal: "right" };
    });
    if (row.style === "section" || row.style === "total") added.font = { bold: true };
    if (row.style === "total") added.eachCell((c) => (c.border = { top: { style: "thin" } }));
    row.colors?.forEach((color, i) => {
      const c = added.getCell(i + 1);
      if (color) c.font = { ...c.font, color: { argb: `FF${CELL_COLORS[color]}` } };
    });
  }

  table.columns.forEach((name, i) => {
    sheet.getColumn(i + 1).width = Math.min(60, Math.max(10, name.length, ...table.rows.map((r) => width(r.cells[i]))) + 2);
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
