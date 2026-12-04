import { expect, test } from "@playwright/test";
import { openForm, rowAmount, visible } from "./helpers";

/** A recorded invoice payment is edited in place; the balance and the P&L follow. */
test("correct a recorded invoice payment", async ({ page }) => {
  await page.goto("/reports/profit-and-loss");
  const before = await rowAmount(page, "Total income");

  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Harbor Labs");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  await openForm(page, "/invoices/new");
  await page.getByLabel("Customer").selectOption({ label: "Harbor Labs" });
  await page.getByLabel("Invoice date").fill("2026-12-01");
  await page.getByLabel("Due date").fill("2026-12-31");
  await page.getByLabel("Item 1 description").fill("Audit");
  await page.getByLabel("Item 1 quantity").fill("1");
  await page.getByLabel("Item 1 unit price").fill("500");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("heading", { name: "Record a payment" })).toBeVisible();

  await page.waitForLoadState("networkidle");
  await page.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("300");
  await page.getByRole("button", { name: "Record payment" }).filter({ visible: true }).click();
  await expect(page.getByText("Check - to").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Balance").filter({ visible: true }).locator("..")).toContainText("$200.00");

  await visible(page, "button").filter({ hasText: "Edit payment" }).click();
  const form = visible(page, "form").filter({ has: page.getByRole("button", { name: "Save changes" }) });
  await expect(form.getByLabel("Amount", { exact: true })).toHaveValue("300.00");
  await form.getByLabel("Amount", { exact: true }).fill("500");
  await form.getByLabel("Reference (check no., etc.)").fill("1042");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Check 1042 - to").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Balance").filter({ visible: true }).locator("..")).toContainText("$0.00");

  await page.goto("/reports/profit-and-loss");
  expect(await rowAmount(page, "Total income")).toBeCloseTo(before + 500, 2);
});
