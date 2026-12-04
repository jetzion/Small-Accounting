import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** Emailing an invoice: the form starts filled in, bad addresses are refused, and nothing is sent or recorded while email is off. */
test("invoice email form, with sending turned off for tests", async ({ page }) => {
  await page.goto("/invoices");
  await visible(page, "a").filter({ hasText: "INV-2026-0001" }).first().click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await openForm(page, page.url());
  await page.getByRole("button", { name: "Email invoice" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Email invoice" }).filter({ visible: true })).toBeDisabled();

  const field = (label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });
  await expect(field("Subject")).toHaveValue("Invoice INV-2026-0001");
  await expect(field("Message")).toHaveValue(/Please find attached invoice INV-2026-0001 for \$600\.00, due Dec 31, 2026\. It is paid in full\./);

  await field("To").fill("ap@acme.test, not-an-address");
  await page.getByRole("button", { name: "Send email" }).filter({ visible: true }).click();
  await expect(visible(page, "p").filter({ hasText: "Enter valid email addresses, separated by commas." })).toBeVisible();

  await field("To").fill("ap@acme.test");
  await page.getByRole("button", { name: "Send email" }).filter({ visible: true }).click();
  await expect(visible(page, "[role=alert]").filter({ hasText: "Email is not set up." })).toBeVisible();
  await expect(field("To")).toHaveValue("ap@acme.test");
  await expect(visible(page, "p").filter({ hasText: "Emailed to" })).toHaveCount(0);
});
