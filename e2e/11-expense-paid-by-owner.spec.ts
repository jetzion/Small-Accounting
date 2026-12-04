import { expect, test, type Page } from "@playwright/test";
import { openForm, rowAmount, visible } from "./helpers";

/** Owner Contributions on today's Balance Sheet; 0 when the row is not shown yet. */
async function ownerContributions(page: Page) {
  await page.goto("/reports/balance-sheet");
  // The report streams in after the heading.
  await expect(visible(page, "td").filter({ hasText: "Total equity" })).toHaveCount(1);
  const shown = await visible(page, "td:first-child").filter({ hasText: /^\s*Owner Contributions\s*$/ }).count();
  return shown ? rowAmount(page, "Owner Contributions") : 0;
}

/** An expense the owner paid personally: no bank account, recorded as an owner contribution. */
test("expense paid by owner adds to Owner Contributions", async ({ page }) => {
  const before = await ownerContributions(page);

  await openForm(page, "/expenses/new");
  await page.getByLabel("Date paid").fill("2026-12-03");
  await page.getByLabel("Amount").fill("64.10");
  await page.getByLabel("Description").fill("Fuel on personal card");
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Paid by owner" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await expect(visible(page, "dd").filter({ hasText: "Paid by owner" })).toHaveCount(1);

  await page.goto("/expenses?account=owner");
  await expect(visible(page, "tbody tr")).toHaveCount(1);
  await expect(visible(page, "tbody tr")).toContainText("Fuel on personal card");

  expect(await ownerContributions(page)).toBeCloseTo(before + 64.1, 2);
});
