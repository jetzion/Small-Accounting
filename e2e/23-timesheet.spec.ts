import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** A project is set up with its customer and rate; hours are picked against it per day, shown with the customer, and become a draft invoice with one line per day. */
test("track hours per project and invoice them", async ({ page }) => {
  await openForm(page, "/customers/new");
  await page.getByLabel("Name", { exact: true }).fill("Timesheet Client");
  await page.getByRole("button", { name: "Save customer" }).click();
  await page.waitForURL(/\/customers$/);

  await openForm(page, "/timesheet/projects");
  const newProject = page.getByRole("form", { name: "New project" });
  await newProject.getByLabel("Project name").fill("Project ABC");
  await newProject.getByLabel("Customer").selectOption({ label: "Timesheet Client" });
  await newProject.getByLabel("Hourly rate").fill("100");
  await newProject.getByRole("button", { name: "Add project" }).click();
  await expect(page.getByRole("form", { name: "Project Project ABC" })).toBeVisible();
  await expect(newProject.getByLabel("Project name")).toHaveValue("");

  await openForm(page, "/timesheet");
  const rows = visible(page, "tbody tr");
  const total = visible(page, "tfoot tr");
  const field = (label: string) => page.getByLabel(label, { exact: true });
  await field("Project").selectOption({ label: "Project ABC (Timesheet Client)" });
  await field("Date").fill("2026-07-23");
  await field("Hours").fill("2.5");
  await field("Notes").fill("Kickoff");
  await page.getByRole("button", { name: "Add hours" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(/Jul 23, 2026\s*Project ABC\s*Timesheet Client\s*2\.50\s*Kickoff/);
  await expect(field("Project")).toHaveValue(/[0-9a-f-]{36}/);
  await expect(field("Date")).toHaveValue("2026-07-23");
  await expect(field("Hours")).toHaveValue("");

  await field("Date").fill("2026-07-24");
  await field("Hours").fill("1.25");
  await page.getByRole("button", { name: "Add hours" }).click();
  await expect(rows).toHaveCount(2);
  await expect(total).toContainText("3.75");

  await page.getByRole("navigation", { name: "Filter by project" }).getByRole("link", { name: "Project ABC" }).click();
  await page.waitForURL(/project=/);
  const billing = page.getByRole("region", { name: "Billing" });
  await expect(billing).toContainText("Timesheet Client · $100.00/hr · Unbilled: 3.75 hr ($375.00)");

  await page.getByRole("button", { name: "Invoice unbilled hours" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await expect(visible(page, "body")).toContainText("Project ABC - Jul 23, 2026 - Kickoff");
  await expect(visible(page, "body")).toContainText("Project ABC - Jul 24, 2026");
  await expect(visible(page, "body")).toContainText("$375.00");

  await page.goBack();
  await page.reload();
  await expect(billing).toContainText("Unbilled: 0.00 hr");
  await expect(page.getByRole("button", { name: "Invoice unbilled hours" })).toHaveCount(0);
  await expect(rows.first().getByRole("link", { name: "Draft" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
});
