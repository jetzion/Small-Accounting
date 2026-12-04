import { expect, test, type Page } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** Create and send a one-line invoice for `customer`; returns its page URL. */
async function sendInvoice(page: Page, customer: string) {
  await openForm(page, "/invoices/new");
  await page.getByLabel("Customer").selectOption({ label: customer });
  await page.getByLabel("Item 1 description").fill("Repairs");
  await page.getByLabel("Item 1 unit price").fill("120");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("heading", { name: "Record a payment" })).toBeVisible();
  return page.url();
}

async function changeNumber(page: Page, number: string) {
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Change number" }).click();
  await page.getByLabel("Invoice number").fill(number);
  await page.getByRole("button", { name: "Save number" }).click();
}

/** The administrator overwrites a sent invoice's number; a number in use is refused. */
test("change a sent invoice's number", async ({ page }) => {
  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Harbor Cafe");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  const first = await sendInvoice(page, "Harbor Cafe");
  await changeNumber(page, "HC-0897");
  await expect(visible(page, "h1")).toContainText("HC-0897");

  await sendInvoice(page, "Harbor Cafe");
  await changeNumber(page, "HC-0897");
  await expect(visible(page, "main [role=alert]")).toHaveText("Another invoice is already numbered HC-0897.");

  await page.goto(first);
  await expect(visible(page, "h1")).toContainText("HC-0897");
});
