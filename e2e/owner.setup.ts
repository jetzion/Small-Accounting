import { expect, test as setup } from "@playwright/test";

/** Sign up the owner, then create the accounts and category the flows use. */
setup("owner, accounts and a category", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Owner");
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("/");

  for (const [name, kind, opening] of [
    ["Checking", "Checking", "1000"],
    ["Truck loan", "Loan", "5000"],
  ]) {
    await page.goto("/bank-accounts/new");
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Type").selectOption({ label: kind });
    await page.getByLabel("Opening balance (owed, for cards and loans)").fill(opening);
    await page.getByLabel("Opening balance date").fill("2026-01-01");
    await page.getByRole("button", { name: "Save account" }).click();
    await page.waitForURL(/\/bank-accounts$/);
  }

  await page.goto("/categories/new");
  await page.getByLabel("Name").fill("Supplies");
  await page.getByRole("button", { name: "Save category" }).click();
  await page.waitForURL(/\/categories(\/[0-9a-f-]{36})?$/);
  await expect(page.getByText("Supplies").first()).toBeVisible();

  await page.context().storageState({ path: "e2e/.auth/owner.json" });
});
