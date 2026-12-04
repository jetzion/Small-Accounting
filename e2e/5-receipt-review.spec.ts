import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

const heic = { name: "parking.heic", mimeType: "image/heic", buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(16)]) };
const pdf = { name: "personal.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n% personal\n") };

async function upload(page: import("@playwright/test").Page, file: typeof pdf) {
  await openForm(page, "/receipts");
  await visible(page, "input[type=file]").setInputFiles(file);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("heading", { name: file.name })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** PRD 3.8 steps 8 to 10: review, approve into an expense with the receipt attached; or reject. */
test("receipt review: approve into a posted expense, or reject", async ({ page }) => {
  await upload(page, heic);
  const receiptUrl = page.url();
  // A failed reading (HEIC is not sent to the AI) must be confirmed as checked by hand.
  await page.getByRole("button", { name: "Read with AI" }).click();
  await expect(visible(page, "h2").filter({ hasText: "AI reading failed" })).toBeVisible();
  await page.getByRole("link", { name: "Review and create expense" }).click();
  await page.waitForURL(`${receiptUrl}/review`);
  await page.waitForLoadState("networkidle");

  await expect(visible(page, "form")).toContainText("The AI could not read this receipt");
  await page.getByLabel("Date paid").fill("2026-12-01");
  await page.getByLabel("Amount").fill("12.34");
  await page.getByLabel("Description").fill("Parking");
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Checking" });
  await page.getByLabel("I checked every field against the receipt").check();
  await page.getByRole("button", { name: "Approve and post" }).click();

  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Parking" })).toContainText("Posted");
  await expect(visible(page, "a").filter({ hasText: "parking.heic" })).toBeVisible();
  await page.goto(receiptUrl);
  await expect(visible(page, "a").filter({ hasText: "Dec 1, 2026 - Parking - $12.34" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review and create expense" })).toHaveCount(0);

  // The same file again: its review warns that the first copy is already an expense.
  await upload(page, heic);
  await page.getByRole("link", { name: "Review and create expense" }).click();
  await page.waitForURL(/\/review$/);
  const notice = visible(page, "[role=status]").filter({ hasText: "The same file was uploaded before" });
  await expect(notice).toContainText("attached to Parking, Dec 1, 2026, $12.34");

  await upload(page, pdf);
  await page.getByLabel("Reason for rejecting (optional)").fill("Personal purchase");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(visible(page, "[role=status]").filter({ hasText: "Rejected" })).toContainText("Personal purchase");
  await page.goto("/receipts");
  await expect(visible(page, "tr").filter({ hasText: "personal.pdf" })).toContainText("Rejected");
});
