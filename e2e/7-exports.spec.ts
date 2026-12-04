import { expect, request, test, type Page } from "@playwright/test";
import { rowAmount, visible } from "./helpers";

/** Click the page's "Download CSV" link and return the file's name and lines. */
async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent("download"), visible(page, "a").filter({ hasText: "Download CSV" }).click()]);
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
  return { name: file.suggestedFilename(), lines: text.replace(/^﻿/, "").trimEnd().split("\r\n") };
}

/** The amount in the CSV row whose first cell is `name`. */
const csvAmount = (lines: string[], name: string) => Number(lines.find((l) => l.startsWith(`${name},`))!.split(",").at(-1));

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
