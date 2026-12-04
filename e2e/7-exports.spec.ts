import { expect, request, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";
import { csvAmount, download, fetchFile, rowAmount, visible } from "./helpers";

/** PRD 3.12: reports export to CSV with the same figures as the page. */
test("reports download as CSV with the page's totals", async ({ page }) => {
  await page.goto("/reports/balance-sheet?asOf=2026-12-31");
  let csv = await download(page);
  expect(csv.name).toBe("balance-sheet_2026-12-31.csv");
  expect(csv.lines.slice(0, 2)).toEqual(["Balance Sheet (Cash Basis)", "\"As of Dec 31, 2026\""]);
  expect(csvAmount(csv.lines, "Total assets")).toBeCloseTo(await rowAmount(page, "Total assets"), 2);
  expect(csvAmount(csv.lines, "Total liabilities and equity")).toBeCloseTo(await rowAmount(page, "Total liabilities and equity"), 2);

  await page.goto("/reports/profit-and-loss?period=year&year=2026");
  csv = await download(page);
  expect(csv.name).toBe("profit-and-loss_2026-01-01_2026-12-31.csv");
  expect(csvAmount(csv.lines, "Net income")).toBeCloseTo(await rowAmount(page, "Net income"), 2);
  expect(csvAmount(csv.lines, "Total expenses")).toBeCloseTo(await rowAmount(page, "Total expenses"), 2);

  await page.goto("/reports/payables");
  csv = await download(page);
  expect(csv.lines[3]).toBe("Bill,Vendor,Date,Due,Days overdue,Aging,Total,Paid,Balance");
  const open = Number((await visible(page, "dd").first().innerText()).replace(/[^0-9.]/g, ""));
  expect(csvAmount(csv.lines, "Total")).toBeCloseTo(open, 2);
});

/** Without a cookie the proxy redirects; with a forged one the route itself refuses. The empty storage state drops the signed-in cookie this project uses. */
test("exports refuse a request without a valid session", async ({ baseURL }) => {
  const anonymous = await request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  for (const path of ["/reports/profit-and-loss/export", "/reports/balance-sheet/export", "/reports/receivables/export", "/reports/payables/export"]) {
    const noCookie = await anonymous.get(path, { maxRedirects: 0 });
    expect([noCookie.status(), noCookie.headers().location], path).toEqual([307, "/login"]);
    const forged = await anonymous.get(path, { maxRedirects: 0, headers: { Cookie: "better-auth.session_token=forged" } });
    expect(forged.status(), path).toBe(401);
  }
  await anonymous.dispose();
});

/** PRD 3.12: reports export to Excel, amounts as numbers. */
test("the P&L downloads as an Excel workbook with the page's net income", async ({ page }) => {
  await page.goto("/reports/profit-and-loss?period=year&year=2026");
  const file = await fetchFile(page, "Download Excel");
  expect(file.name).toBe("profit-and-loss_2026-01-01_2026-12-31.xlsx");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file.bytes as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  let net: unknown;
  sheet.eachRow((row) => {
    if (row.getCell(1).value === "Net income") net = row.getCell(3).value;
  });
  expect(typeof net).toBe("number");
  expect(net as number).toBeCloseTo(await rowAmount(page, "Net income"), 2);
});

/** PRD 3.12: reports export to PDF, with the same figures as the page. */
test("the Balance Sheet downloads as a PDF with the page's totals", async ({ page }) => {
  await page.goto("/reports/balance-sheet?asOf=2026-12-31");
  const file = await fetchFile(page, "Download PDF");
  expect(file.name).toBe("balance-sheet_2026-12-31.pdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(file.bytes)), { mergePages: true });
  expect(text).toContain("Balance Sheet (Cash Basis)");
  for (const name of ["Total assets", "Total liabilities and equity"]) {
    const shown = await visible(page, "tr").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${name}$`) }) }).locator("td").last().innerText();
    expect(text).toContain(`${name} ${shown}`);
  }
});
