import type { Page } from "@playwright/test";

/** Earlier pages stay in the DOM, hidden; read only what is on screen. */
export const visible = (page: Page, selector: string) => page.locator(selector).filter({ visible: true });

/** The amount in the last cell of the visible table row whose first cell is `name`, as a number. */
export async function rowAmount(page: Page, name: string): Promise<number> {
  const row = visible(page, "tr").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^\\s*${name}\\s*$`) }) });
  return dollars(await row.locator("td").last().innerText());
}

/** "$1,234.50" or "($20.00)" or "-$20.00" as a number. */
export const dollars = (text: string) => {
  const n = Number(text.replace(/[^0-9.]/g, ""));
  return /\(|-/.test(text) ? -n : n;
};

/** Open a form page and wait for hydration, so client-side state receives the input. */
export async function openForm(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** Click one of the page's download links and return the file's name and bytes. */
export async function fetchFile(page: Page, link: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), visible(page, "a").filter({ hasText: link }).click()]);
  return { name: file.suggestedFilename(), bytes: Buffer.concat(await (await file.createReadStream()).toArray()) };
}

/** Download the page's CSV and return its name and lines. */
export async function download(page: Page) {
  const file = await fetchFile(page, "Download CSV");
  const text = file.bytes.toString("utf8");
  return { name: file.name, lines: text.replace(/^\uFEFF/, "").trimEnd().split("\r\n") };
}

/** The amount in the CSV row whose first cell is `name`. */
export const csvAmount = (lines: string[], name: string) => Number(lines.find((l) => l.startsWith(`${name},`))!.split(",").at(-1));

