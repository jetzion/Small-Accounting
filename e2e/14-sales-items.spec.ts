import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** An item from the Items list fills an invoice line; its unit and price can be changed on the invoice. */
test("pick a product or service on an invoice line", async ({ page }) => {
  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Lakeside Dental");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  await openForm(page, "/items/new");
  await page.getByLabel("Product or service").fill("Network setup");
  await page.getByLabel("Description").fill("Router and Wi-Fi install");
  await page.getByLabel("Unit price").fill("85");
  await expect(page.getByLabel("Units")).toHaveValue("hr");
  await page.getByRole("button", { name: "Save item" }).click();
  await page.waitForURL(/\/items$/);
  await expect(visible(page, "main table")).toContainText("Network setup");

  await openForm(page, "/invoices/new");
  await page.getByLabel("Customer").selectOption({ label: "Lakeside Dental" });
  await page.getByLabel("Item 1 product or service").selectOption({ label: "Network setup" });
  await expect(page.getByLabel("Item 1 description")).toHaveValue("Network setup - Router and Wi-Fi install");
  await expect(page.getByLabel("Item 1 units")).toHaveValue("hr");
  await expect(page.getByLabel("Item 1 unit price")).toHaveValue("85");

  await page.getByLabel("Item 1 quantity").fill("5");
  await page.getByLabel("Item 1 units").selectOption("qty");
  await page.getByLabel("Item 1 unit price").fill("90");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await expect(visible(page, "main")).toContainText("Network setup - Router and Wi-Fi install");
  await expect(visible(page, "main table").first()).toContainText("5 qty");
  await expect(visible(page, "main")).toContainText("$450.00");
});
