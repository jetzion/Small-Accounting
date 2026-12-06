import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

const CSV = `PRODUCT/SERVICE,DESCRIPTION,QUANTITY,RATE,AMOUNT
Content writing,10/11/25 Blog post,1.5,99,148.50
content writing,10/12/25 FAQ draft,2,,
Unknown thing,Mystery work,1,,
`;

/** A CSV of product, description and quantity fills invoice lines; units and price come from the item. */
test("import invoice lines from a CSV", async ({ page }) => {
  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Harbor Books");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  await openForm(page, "/items/new");
  await page.getByLabel("Product or service").fill("Content writing");
  await page.getByLabel("Unit price").fill("42");
  await page.getByRole("button", { name: "Save item" }).click();
  await page.waitForURL(/\/items$/);

  await openForm(page, "/invoices/new");
  await page.getByLabel("Customer").selectOption({ label: "Harbor Books" });
  await page.getByLabel("Import CSV").setInputFiles({ name: "lines.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });

  await expect(page.getByLabel("Item 1 product or service")).toHaveValue(/.+/);
  await expect(page.getByLabel("Item 1 description")).toHaveValue("10/11/25 Blog post");
  await expect(page.getByLabel("Item 1 quantity")).toHaveValue("1.5");
  await expect(page.getByLabel("Item 1 units")).toHaveValue("hr");
  await expect(page.getByLabel("Item 1 unit price")).toHaveValue("42");
  await expect(page.getByLabel("Item 2 unit price")).toHaveValue("42");
  await expect(page.getByLabel("Item 3 unit price")).toHaveValue("");
  await expect(page.getByLabel("Item 4 description")).toHaveCount(0);
  await expect(visible(page, "main")).toContainText("CSV line 4: No product or service named 'Unknown thing'.");

  await page.getByRole("button", { name: "Remove item 3" }).click();
  await expect(visible(page, "main")).toContainText("$147.00");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await expect(visible(page, "main")).toContainText("10/12/25 FAQ draft");
  await expect(visible(page, "main")).toContainText("$147.00");
});

/** Remove all items clears the table back to one blank line, after a confirmation. */
test("remove all invoice items", async ({ page }) => {
  await openForm(page, "/invoices/new");
  await expect(page.getByRole("button", { name: "Remove all items" })).toBeDisabled();
  await page.getByLabel("Import CSV").setInputFiles({ name: "lines.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await expect(page.getByLabel("Item 3 description")).toHaveValue("Mystery work");

  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Remove all items" }).click();
  await expect(page.getByLabel("Item 3 description")).toHaveValue("Mystery work");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove all items" }).click();
  await expect(page.getByLabel("Item 2 description")).toHaveCount(0);
  await expect(page.getByLabel("Item 1 description")).toHaveValue("");
  await expect(visible(page, "main")).not.toContainText("CSV line 4");
  await expect(page.getByRole("button", { name: "Remove all items" })).toBeDisabled();
});
