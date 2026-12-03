import { expect, test } from "@playwright/test";
import { dollars, rowAmount, visible } from "./helpers";

/** PRD 12.3 item 6: the Balance Sheet balances, and its cash agrees with the bank account. */
test("balance sheet balances and matches the bank balance", async ({ page }) => {
  await page.goto("/bank-accounts");
  const checking = dollars(await visible(page, "tr").filter({ hasText: "Checking" }).locator("td").last().innerText());

  await page.goto("/reports/balance-sheet");
  await expect(page.getByText("Balanced: total assets equal total liabilities and equity.")).toBeVisible();
  const assets = await rowAmount(page, "Total assets");
  expect(await rowAmount(page, "Total liabilities and equity")).toBeCloseTo(assets, 2);
  expect(await rowAmount(page, "Checking")).toBeCloseTo(checking, 2);
  expect(await rowAmount(page, "Truck loan")).toBeCloseTo(5000, 2);
  expect(await rowAmount(page, "Total liabilities")).toBeCloseTo(5000, 2);
});
