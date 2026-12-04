import { expect, test, type Page } from "@playwright/test";
import { openForm, visible } from "./helpers";

/** Drop files, given as name and text content, onto the receipt upload form. */
async function dropFiles(page: Page, files: { name: string; type: string; text: string }[]) {
  const dataTransfer = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(new File([f.text], f.name, { type: f.type }));
    return dt;
  }, files);
  const form = visible(page, "form").filter({ has: page.locator("input[type=file]") });
  await form.dispatchEvent("dragover", { dataTransfer });
  await form.dispatchEvent("drop", { dataTransfer });
}

const pdf = (name: string) => ({ name, type: "application/pdf", text: "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n" });

/** A receipt dragged onto the Receipts page is uploaded; several at once are refused. */
test("drag and drop a receipt", async ({ page }) => {
  await openForm(page, "/receipts");
  await dropFiles(page, [pdf("a.pdf"), pdf("b.pdf")]);
  await expect(visible(page, "form [role=alert]")).toHaveText("Drop one file at a time.");

  await dropFiles(page, [pdf("dropped-fuel.pdf")]);
  await page.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "dropped-fuel.pdf" })).toBeVisible();
});
