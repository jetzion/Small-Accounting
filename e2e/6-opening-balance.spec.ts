import { expect, test } from "@playwright/test";
import { dollars, openForm, visible } from "./helpers";

/** A wrong opening balance is corrected on the account's edit page; balances follow from the opening date. */
test("correct a bank account's opening balance", async ({ page }) => {
  await openForm(page, "/bank-accounts/new");
  await page.getByLabel("Name").fill("Petty cash");
  await page.getByLabel("Type").selectOption({ label: "Cash" });
  await page.getByLabel("Opening balance (owed, for cards and loans)").fill("100");
  await page.getByLabel("Opening balance date").fill("2026-01-01");
  await page.getByRole("button", { name: "Save account" }).click();
  await page.waitForURL(/\/bank-accounts$/);

  await visible(page, "a").filter({ hasText: "Petty cash" }).click();
  await page.waitForURL(/\/bank-accounts\/[0-9a-f-]{36}$/);
  const accountUrl = page.url();
  await openForm(page, `${accountUrl}/edit`);
  const field = page.getByLabel("Correct opening balance");
  await expect(field).toHaveValue("100.00");
  await field.fill("100");
  await page.getByRole("button", { name: "Correct opening balance" }).click();
  await expect(visible(page, "form [role=alert]")).toHaveText("That is already the opening balance.");

  await field.fill("142.50");
  await page.getByRole("button", { name: "Correct opening balance" }).click();
  await page.waitForURL(accountUrl);
  const closing = visible(page, "tfoot tr").filter({ hasText: "Balance now" });
  expect(dollars(await closing.locator("td").last().innerText())).toBeCloseTo(142.5, 2);
  await expect(visible(page, "tbody")).toContainText("Opening balance of Petty cash corrected from $100.00 to $142.50");

  await visible(page, "a").filter({ hasText: "Opening balance of Petty cash corrected" }).click();
  await expect(page.getByRole("heading", { name: "Opening balance correction" })).toBeVisible();
  await expect(page.getByText("Void this transaction")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "its bank account" })).toHaveAttribute("href", new URL(`${accountUrl}/edit`).pathname);
});
