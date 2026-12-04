import { expect, test } from "@playwright/test";
import { csvAmount, download, rowAmount, visible } from "./helpers";

/** PRD 3.12 D: income by customer, month, invoice, and payment method; every view totals the P&L's income. */
test("income report totals agree with the P&L in every view", async ({ page }) => {
  await page.goto("/reports/profit-and-loss");
  const income = await rowAmount(page, "Total income");
  expect(income).toBeGreaterThan(0);

  await page.goto("/reports/income");
  for (const view of ["By customer", "By month", "By invoice", "By payment method", "Every line"]) {
    await visible(page, "nav[aria-label='Group by'] a").filter({ hasText: view }).click();
    await expect(visible(page, "nav[aria-label='Group by'] [aria-current=page]")).toHaveText(view);
    const total = visible(page, "tr").filter({ has: page.locator("td:first-child", { hasText: /^Total$/ }) }).locator("td");
    const cell = view === "Every line" ? total.last() : total.nth(1);
    expect(Number((await cell.innerText()).replace(/[^0-9.-]/g, "")), view).toBeCloseTo(income, 2);
  }

  // The invoice paid by check in the first spec: its customer row, and its line linking to the invoice.
  await expect(visible(page, "tr").filter({ hasText: "Acme Builders" }).first()).toContainText("Check");
  await expect(visible(page, "td a").first()).toHaveAttribute("href", /^\/(invoices|transactions)\//);

  const csv = await download(page);
  expect(csv.name).toMatch(/^income-by-lines_\d{4}-01-01_\d{4}-12-31\.csv$/);
  expect(csv.lines[3]).toBe("Date,Customer,Invoice,Method,Account,Memo,Amount");
  expect(csvAmount(csv.lines, "Total")).toBeCloseTo(income, 2);
});
