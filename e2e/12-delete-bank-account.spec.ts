import { expect, test, type Page } from "@playwright/test";
import { openForm, visible } from "./helpers";

async function addAccount(page: Page, name: string) {
  await openForm(page, "/bank-accounts/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Type").selectOption({ label: "Savings" });
  await page.getByLabel("Opening balance (owed, for cards and loans)").fill("250");
  await page.getByLabel("Opening balance date").fill("2026-01-01");
  await page.getByRole("button", { name: "Save account" }).click();
  await page.waitForURL(/\/bank-accounts$/);
}

/** Open the account's page and press Delete, accepting the confirmation. */
async function deleteAccount(page: Page, name: string) {
  await page.goto("/bank-accounts");
  await visible(page, "a").filter({ hasText: new RegExp(`^${name}$`) }).click();
  await page.waitForURL(/\/bank-accounts\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete" }).click();
}

/** An account created by mistake can be deleted; one with transactions cannot. */
test("delete a bank account created by mistake", async ({ page }) => {
  await addAccount(page, "Savings typo");
  await deleteAccount(page, "Savings typo");
  await page.waitForURL(/\/bank-accounts$/);
  await expect(visible(page, "a").filter({ hasText: "Savings typo" })).toHaveCount(0);

  await addAccount(page, "Rainy day");
  await openForm(page, "/transactions/new");
  await page.getByLabel("Type").selectOption({ label: "Owner contribution" });
  await page.getByLabel("Amount").fill("40");
  await page.getByLabel("Deposited to").selectOption({ label: "Rainy day" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/new"));

  await deleteAccount(page, "Rainy day");
  await expect(visible(page, "main [role=alert]")).toHaveText("This account has transactions, so it cannot be deleted. Deactivate it instead.");
});
