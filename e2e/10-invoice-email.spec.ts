import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** Emailing an invoice: the form starts filled in, the preview shows the email before sending, bad addresses are refused, and nothing is sent or recorded while email is off. */
test("invoice email form, with sending turned off for tests", async ({ page }) => {
  await page.goto("/invoices");
  await visible(page, "a").filter({ hasText: "INV-1001" }).first().click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  await openForm(page, page.url());
  await page.getByRole("button", { name: "Email invoice" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Email invoice" }).filter({ visible: true })).toBeDisabled();

  const field = (label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true });
  const preview = page.getByRole("region", { name: "Email preview" });
  await expect(field("Subject")).toHaveValue("Invoice INV-1001");
  await expect(field("Message")).toHaveValue(/Please find attached invoice INV-1001 for \$600\.00, due Dec 31, 2026\. It is paid in full\./);
  await expect(button("Send email")).toHaveCount(0);

  await field("To").fill("ap@acme.test, not-an-address");
  await button("Preview").click();
  await button("Send email").click();
  await expect(visible(page, "p").filter({ hasText: "Enter valid email addresses, separated by commas." })).toBeVisible();

  await field("To").fill("ap@acme.test");
  await page.getByLabel(/^CC me/).check();
  await field("Subject").fill("Your invoice INV-1001");
  await button("Preview").click();
  await expect(field("To")).toHaveCount(0);
  await expect(preview).toContainText("ap@acme.test");
  await expect(preview).toContainText(/CC.+@/);
  await expect(preview).toContainText("Your invoice INV-1001");
  await expect(preview).toContainText("It is paid in full.");
  await expect(preview.getByRole("link", { name: "INV-1001.pdf" })).toBeVisible();

  await button("Edit").click();
  await expect(field("Subject")).toHaveValue("Your invoice INV-1001");
  await button("Preview").click();
  await button("Send email").click();
  await expect(visible(page, "[role=alert]").filter({ hasText: "Email is not set up." })).toBeVisible();
  await expect(field("To")).toHaveValue("ap@acme.test");
  await expect(page.getByLabel(/^CC me/)).toBeChecked();
  await expect(visible(page, "p").filter({ hasText: "Emailed to" })).toHaveCount(0);
});
