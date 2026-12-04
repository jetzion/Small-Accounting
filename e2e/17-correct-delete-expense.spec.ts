import { expect, test, type Page } from "@playwright/test";
import { openForm, rowAmount, visible } from "./helpers";

async function totalExpenses(page: Page) {
  await page.goto("/reports/profit-and-loss");
  await expect(visible(page, "td").filter({ hasText: /^Total expenses$/ })).toBeVisible();
  return rowAmount(page, "Total expenses");
}

/** A posted expense is corrected in place, then deleted by the administrator; the P&L follows each step. */
test("correct and delete a posted expense", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  const before = await totalExpenses(page);

  await openForm(page, "/expenses/new");
  await page.getByLabel("Date paid").fill("2026-12-03");
  await page.getByLabel("Amount").fill("80");
  await page.getByLabel("Description").fill("Toll fees");
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  const expenseUrl = page.url();

  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("heading", { name: "Correct expense" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Amount").fill("65");
  await page.getByRole("button", { name: "Save correction" }).click();
  await page.waitForURL(expenseUrl);
  await expect(visible(page, "main")).toContainText("$65.00");
  expect(await totalExpenses(page)).toBeCloseTo(before + 65, 2);

  await page.goto(expenseUrl);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL(/\/expenses$/);
  await expect(visible(page, "main a").filter({ hasText: "Toll fees" })).toHaveCount(0);
  expect(await totalExpenses(page)).toBeCloseTo(before, 2);
});
