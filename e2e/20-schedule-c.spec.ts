import { expect, test } from "@playwright/test";
import { dollars, download, rowAmount, visible } from "./helpers";

/** Schedule C summary: expenses by category and payer, income, and net; net agrees with the P&L. */
test("schedule C summary nets to the P&L's net income", async ({ page }) => {
  await page.goto("/reports/profit-and-loss?period=year&year=2026");
  const net = await rowAmount(page, "Net income");

  await page.goto("/reports/schedule-c?period=year&year=2026");
  await expect(visible(page, "h2")).toHaveText("Schedule C summary (cash basis)");
  await expect(visible(page, "thead tr").first()).toHaveText(/Schedule C category\s*Expenses paid by\s*Total expenses\s*Income received/);
  await expect(visible(page, "thead tr").last()).toHaveText(/Company\s*Owner/);
  // Each expense row's total is its company and owner amounts added together.
  for (const row of await visible(page, "tbody tr").filter({ hasNotText: /Income received|Net income/ }).all()) {
    const [company, owner, total] = await Promise.all([1, 2, 3].map(async (i) => dollars(await row.locator("td").nth(i).innerText())));
    expect(total).toBeCloseTo(company + owner, 2);
  }
  expect(await rowAmount(page, "Net income")).toBeCloseTo(net, 2);
  await page.screenshot({ path: "test-results/schedule-c.png", fullPage: true });

  const csv = await download(page);
  expect(csv.name).toBe("schedule-c_2026-01-01_2026-12-31.csv");
  expect(csv.lines[3]).toBe("Schedule C category,Expenses paid by company,Expenses paid by owner,Total expenses,Income received");

  // Any year can be typed in, not only years with entries.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Year").fill("2015");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(visible(page, "h2 + p")).toHaveText("2015");
  expect(await rowAmount(page, "Net income")).toBe(0);
});
