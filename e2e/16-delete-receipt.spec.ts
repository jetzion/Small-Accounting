import { expect, test, type Page } from "@playwright/test";
import { openForm, visible } from "./helpers";

const pdf = { name: "parking-twice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nparking twice\n%%EOF\n") };

async function upload(page: Page) {
  await openForm(page, "/receipts");
  await visible(page, "input[type=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
}

const rows = (page: Page) => visible(page, "main table tbody tr").filter({ hasText: pdf.name });

/** A receipt uploaded twice by mistake is deleted; an attached one must be detached first. */
test("delete a receipt uploaded twice", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await openForm(page, "/expenses/new");
  await page.getByLabel("Date paid").fill("2026-12-03");
  await page.getByLabel("Amount").fill("12");
  await page.getByLabel("Description").fill("Parking");
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);

  await upload(page);
  await upload(page);

  await page.getByRole("button", { name: "Delete receipt" }).click();
  await page.waitForURL(/\/receipts$/);
  await expect(rows(page)).toHaveCount(1);

  await rows(page).getByRole("link").first().click();
  await page.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  const expense = visible(page, "select#attachTo");
  await expense.selectOption({ label: "Dec 3, 2026 - Parking - $12.00" });
  await page.getByRole("button", { name: "Save" }).click();
  // The select changes at once; wait for the page to show the saved attachment.
  await expect(visible(page, "main a").filter({ hasText: "Parking" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Delete receipt" }).click();
  await expect(visible(page, "main [role=alert]")).toHaveText("This receipt is attached to an expense or transaction. Detach it first.");
});
