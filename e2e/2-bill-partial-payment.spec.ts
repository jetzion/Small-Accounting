import { expect, test } from "@playwright/test";
import { openForm, rowAmount, visible } from "./helpers";

/** PRD 12.3 item 4: a partly paid bill keeps its balance in payables; only the paid part is expense. */
test("partly paid bill: outstanding balance and cash-basis expense", async ({ page }) => {
  await page.goto("/reports/profit-and-loss");
  const before = await rowAmount(page, "Total expenses");

  await openForm(page, "/vendors/new");
  await page.getByLabel("Name", { exact: true }).fill("Lumber Yard");
  await page.getByRole("button", { name: "Save vendor" }).click();
  await page.waitForURL(/\/vendors$/);

  await openForm(page, "/bills/new");
  await page.getByLabel("Vendor", { exact: true }).selectOption({ label: "Lumber Yard" });
  await page.getByLabel("Vendor's bill number (optional)").fill("LY-100");
  await page.getByLabel("Bill date").fill("2026-12-01");
  await page.getByLabel("Due date").fill("2026-12-31");
  await page.getByLabel("Item 1 description").fill("Lumber");
  await page.getByLabel("Item 1 category").selectOption({ label: "Supplies" });
  await page.getByLabel("Item 1 amount").fill("400");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/bills\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mark as open" }).click();
  await expect(page.getByRole("heading", { name: "Record a payment" })).toBeVisible();

  await page.waitForLoadState("networkidle");
  await page.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("150");
  await page.getByLabel("Paid from").filter({ visible: true }).selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Record payment" }).filter({ visible: true }).click();
  await expect(page.getByText("Check - from Checking").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Partially paid", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  await page.goto("/reports/payables");
  const row = visible(page, "tr").filter({ hasText: "LY-100" });
  await expect(row).toContainText("$250.00");

  await page.goto("/reports/profit-and-loss");
  expect(await rowAmount(page, "Total expenses")).toBeCloseTo(before + 150, 2);
});
