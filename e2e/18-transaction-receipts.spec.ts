import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

const pdf = { name: "deposit-slip.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\ndeposit slip\n%%EOF\n") };

/** A receipt uploaded on a transaction's page is attached to it and shown there; the receipt page links back. */
test("attach a receipt to a transaction", async ({ page }) => {
  await openForm(page, "/transactions/new");
  await page.getByLabel("Type").selectOption({ label: "Owner contribution" });
  await page.getByLabel("Date").fill("2026-12-02");
  await page.getByLabel("Amount").fill("250");
  await page.getByLabel("Deposited to").selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/transactions\/[0-9a-f-]{36}$/);
  const transactionUrl = page.url();
  await page.waitForLoadState("networkidle");

  await visible(page, "input[type=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL(transactionUrl);
  const link = visible(page, "main a").filter({ hasText: "deposit-slip.pdf" });
  await expect(link).toBeVisible();

  await page.getByRole("button", { name: "Enlarge deposit-slip.pdf" }).click();
  const preview = page.getByRole("dialog", { name: "deposit-slip.pdf" });
  await expect(preview.locator("iframe")).toHaveAttribute("src", /\/receipts\/[0-9a-f-]{36}\/file$/);
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();

  await link.click();
  await page.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  await expect(visible(page, "main a").filter({ hasText: "Dec 2, 2026 - Owner contribution - $250.00" })).toBeVisible();
  await expect(visible(page, "select#attachTo")).toHaveValue(transactionUrl.replace(/.*\/transactions\//, "transaction:"));
  await expect(page.getByRole("link", { name: "Review and create expense" })).toHaveCount(0);
});
