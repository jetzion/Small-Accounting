import { expect, test, type Page } from "@playwright/test";
import { openForm, visible } from "./helpers";

async function addExpense(page: Page, date: string, description: string) {
  await openForm(page, "/expenses/new");
  await page.getByLabel("Date paid").fill(date);
  await page.getByLabel("Amount").fill("10");
  await page.getByLabel("Description").fill(description);
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Paid by owner" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
}

/** Choosing a year fills From and To with that whole year and lists only its expenses. */
test("expenses filter by year", async ({ page }) => {
  await addExpense(page, "2025-06-15", "Year filter last year");
  await addExpense(page, "2026-02-01", "Year filter this year");

  await openForm(page, "/expenses?q=Year+filter");
  await expect(visible(page, "tbody tr")).toHaveCount(2);

  await page.getByLabel("Year").selectOption("2025");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("2025-01-01");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("2025-12-31");
  await page.getByRole("button", { name: "Filter" }).click();
  await page.waitForURL(/from=2025-01-01/);

  await expect(visible(page, "tbody tr")).toHaveCount(1);
  await expect(visible(page, "tbody tr")).toContainText("Year filter last year");
  await expect(page.getByLabel("Year")).toHaveValue("2025");

  await page.getByLabel("Year").selectOption("");
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("");
});

/** The last filter comes back when the list is opened again; Clear forgets it. */
test("expenses remember the last filter", async ({ page }) => {
  await addExpense(page, "2025-03-03", "Sticky filter expense");
  await openForm(page, "/expenses?q=Sticky+filter");
  await expect(visible(page, "tbody tr")).toHaveCount(1);

  await page.goto("/");
  await visible(page, "a").filter({ hasText: /^Expenses$/ }).click();
  await expect(page).toHaveURL(/\/expenses\?q=Sticky\+filter$/);
  await expect(visible(page, "tbody tr")).toHaveCount(1);

  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/expenses\?q=Sticky\+filter$/);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).toHaveURL(/\/expenses$/);
  await expect(page.getByLabel("Search")).toHaveValue("");
  await page.goto("/expenses");
  await expect(page).toHaveURL(/\/expenses$/);
});
