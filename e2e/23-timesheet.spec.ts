import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** Hours are added per project and day; the project and date stay for the next entry, a project filter narrows the list, and entries can be deleted. */
test("track hours per day for a project", async ({ page }) => {
  await openForm(page, "/timesheet");
  const rows = visible(page, "tbody tr");
  const total = visible(page, "tfoot tr");

  await page.getByLabel("Project", { exact: true }).fill("Project ABC");
  await page.getByLabel("Date", { exact: true }).fill("2026-07-23");
  await page.getByLabel("Hours", { exact: true }).fill("2.5");
  await page.getByLabel("Notes", { exact: true }).fill("Kickoff");
  await page.getByRole("button", { name: "Add hours" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(/Jul 23, 2026\s*Project ABC\s*2\.50\s*Kickoff/);
  await expect(page.getByLabel("Project", { exact: true })).toHaveValue("Project ABC");
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue("2026-07-23");
  await expect(page.getByLabel("Hours", { exact: true })).toHaveValue("");

  await page.getByLabel("Date", { exact: true }).fill("2026-07-24");
  await page.getByLabel("Hours", { exact: true }).fill("1.25");
  await page.getByRole("button", { name: "Add hours" }).click();
  await expect(rows).toHaveCount(2);

  await page.getByLabel("Project", { exact: true }).fill("Project XYZ");
  await page.getByLabel("Hours", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Add hours" }).click();
  await expect(rows).toHaveCount(3);
  await expect(total).toContainText("7.75");

  await page.getByRole("navigation", { name: "Projects" }).getByRole("link", { name: "Project ABC" }).click();
  await page.waitForURL(/project=/);
  await expect(rows).toHaveCount(2);
  await expect(total).toContainText("3.75");

  await page.getByRole("button", { name: "Delete 1.25 hours on Jul 24, 2026" }).click();
  await expect(rows).toHaveCount(1);
  await expect(total).toContainText("2.50");
});
