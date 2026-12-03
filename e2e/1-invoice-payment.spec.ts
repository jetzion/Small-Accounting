import { expect, test } from "@playwright/test";
import { openForm, rowAmount } from "./helpers";

/** PRD 12.3 item 1: create an invoice, record its payment, and see the income in the P&L. */
test("invoice paid in full shows as income in the P&L", async ({ page }) => {
  await page.goto("/reports/profit-and-loss");
  const before = await rowAmount(page, "Total income");

  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Acme Builders");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  await openForm(page, "/invoices/new");
  await page.getByLabel("Customer").selectOption({ label: "Acme Builders" });
  await page.getByLabel("Invoice date").fill("2026-12-01");
  await page.getByLabel("Due date").fill("2026-12-31");
  await page.getByLabel("Item 1 description").fill("Site survey");
  await page.getByLabel("Item 1 quantity").fill("2");
  await page.getByLabel("Item 1 unit price").fill("300");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("heading", { name: "Record a payment" })).toBeVisible();

  await page.waitForLoadState("networkidle");
  await page.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("600");
  await page.getByLabel("Deposit to").filter({ visible: true }).selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Record payment" }).filter({ visible: true }).click();
  await expect(page.getByText("Check - to Checking").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Balance").filter({ visible: true }).locator("..")).toContainText("$0.00");

  await page.goto("/reports/profit-and-loss");
  expect(await rowAmount(page, "Total income")).toBeCloseTo(before + 600, 2);
});
