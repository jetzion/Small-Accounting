import { expect, test } from "@playwright/test";
import { openForm, visible } from "./helpers";

const pdf = { name: "toner.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n") };
const png = {
  name: "pixel.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
};

/** PRD 3.8: upload receipts, store them privately, preview them, attach them to an expense. */
test("receipts: upload, preview, attach, duplicate warning, private file", async ({ page, playwright }) => {
  await openForm(page, "/expenses/new");
  await page.getByLabel("Date paid").fill("2026-12-02");
  await page.getByLabel("Amount").fill("45");
  await page.getByLabel("Description").fill("Toner");
  await page.getByLabel("Category").selectOption({ label: "Supplies" });
  await page.getByLabel("Paid from").selectOption({ label: "Checking" });
  await page.getByRole("button", { name: "Save and post" }).click();
  await page.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  const expenseUrl = page.url();

  await openForm(page, "/receipts");
  await visible(page, "input[type=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  const receiptUrl = page.url();
  await expect(page.getByRole("heading", { name: "toner.pdf" })).toBeVisible();
  await expect(visible(page, "iframe")).toHaveAttribute("src", /\/file$/);

  const file = await page.request.get(`${receiptUrl}/file`);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("application/pdf");
  expect(file.headers()["content-security-policy"]).toBe("frame-ancestors 'self'");
  expect(await file.body()).toEqual(pdf.buffer);
  expect((await page.request.get("/receipts")).headers()["content-security-policy"]).toBe("frame-ancestors 'none'");

  // An explicit empty state: a new request context otherwise inherits the project's signed-in storageState.
  const anonymous = await playwright.request.newContext({ storageState: { cookies: [], origins: [] } });
  const noCookie = await anonymous.get(`${receiptUrl}/file`, { maxRedirects: 0 });
  expect([noCookie.status(), noCookie.headers()["location"]]).toEqual([307, "/login"]);
  const fakeCookie = await anonymous.get(`${receiptUrl}/file`, { maxRedirects: 0, headers: { cookie: "better-auth.session_token=fake.value" } });
  expect(fakeCookie.status()).toBe(401);
  await anonymous.dispose();

  await page.waitForLoadState("networkidle");
  await visible(page, "select#expenseId").selectOption({ label: "Dec 2, 2026 - Toner - $45.00" });
  await page.getByRole("button", { name: "Save" }).click();
  await visible(page, "a").filter({ hasText: "Toner (Dec 2, 2026, $45.00)" }).click();
  await page.waitForURL(expenseUrl);
  await expect(visible(page, "a").filter({ hasText: "toner.pdf" })).toHaveCount(1);
  await expect(visible(page, "iframe[title='toner.pdf']")).toHaveAttribute("src", `${new URL(receiptUrl).pathname}/file#toolbar=0&navpanes=0&view=FitH`);

  await page.waitForLoadState("networkidle");
  await visible(page, "input[type=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(visible(page, "a").filter({ hasText: "toner.pdf" })).toHaveCount(2);
  await visible(page, "a").filter({ hasText: "toner.pdf" }).last().click();
  await expect(visible(page, "[role=status]")).toContainText("The same file was uploaded before");

  await openForm(page, "/receipts");
  await visible(page, "input[type=file]").setInputFiles(png);
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL((url) => /\/receipts\/[0-9a-f-]{36}$/.test(url.pathname) && url.href !== receiptUrl);
  const img = visible(page, "img[alt='pixel.png']");
  await expect(img).toBeVisible();
  // Visible is not loaded: wait for the file to arrive and decode.
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);

  // The app may frame its receipt files (the PDF preview). Headless Chromium shows no PDFs, so frame
  // the image file: a frame blocked by frame-ancestors lands on chrome-error:// instead.
  const pngFile = `${page.url()}/file`;
  await page.evaluate((src) => document.body.append(Object.assign(document.createElement("iframe"), { src })), pngFile);
  await expect.poll(() => page.frames().map((f) => f.url())).toContain(pngFile);

  await openForm(page, "/receipts");
  await visible(page, "input[type=file]").setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("just text") });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(visible(page, "form [role=alert]")).toHaveText("Upload a PDF, JPG, PNG or HEIC file.");

  // AI reading: HEIC is refused before any call, so this checks the button and the failure panel offline.
  const heic = { name: "photo.heic", mimeType: "image/heic", buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(16)]) };
  await visible(page, "input[type=file]").setInputFiles(heic);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("heading", { name: "photo.heic" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Read with AI" }).click();
  await expect(visible(page, "h2").filter({ hasText: "AI reading failed" })).toBeVisible();
  await expect(visible(page, "section")).toContainText("AI reading supports PDF, JPG and PNG receipts.");
  await expect(page.getByRole("button", { name: "Read again" })).toBeVisible();
});
