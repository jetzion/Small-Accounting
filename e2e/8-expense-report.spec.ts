import { expect, test } from "@playwright/test";
import { csvAmount, download, rowAmount, visible } from "./helpers";

/** PRD 3.12 C: expenses by category, vendor, month, and account, beside last year; every view totals the P&L's expenses. */
test("expense report totals agree with the P&L in every view", async ({ page }) => {
  await page.goto("/reports/profit-and-loss?period=year&year=2026");
  const expenses = await rowAmount(page, "Total expenses");
  expect(expenses).toBeGreaterThan(0);

  await page.goto("/reports/expenses?period=year&year=2026");
  await expect(visible(page, "p").filter({ hasText: "2026, by category, compared with 2025" })).toBeVisible();
  for (const view of ["By category", "By vendor", "By month", "By paid from", "Every line"]) {
    await visible(page, "nav[aria-label='Group by'] a").filter({ hasText: view }).click();
    await expect(visible(page, "nav[aria-label='Group by'] [aria-current=page]")).toHaveText(view);
    const total = visible(page, "tr").filter({ has: page.locator("td:first-child", { hasText: /^Total$/ }) }).locator("td");
    const cell = view === "Every line" ? total.last() : total.nth(1);
    expect(Number((await cell.innerText()).replace(/[^0-9.-]/g, "")), view).toBeCloseTo(expenses, 2);
  }

  // Every line links to its record, and the period picker keeps the view.
  await expect(visible(page, "td a").first()).toHaveAttribute("href", /^\/(expenses|bills|transactions)\//);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(visible(page, "nav[aria-label='Group by'] [aria-current=page]")).toHaveText("Every line");

  const csv = await download(page);
  expect(csv.name).toBe("expenses-by-lines_2026-01-01_2026-12-31.csv");
  expect(csv.lines[3]).toBe("Date,Vendor,Category,Paid from,Memo,Amount");
  expect(csvAmount(csv.lines, "Total")).toBeCloseTo(expenses, 2);
});
