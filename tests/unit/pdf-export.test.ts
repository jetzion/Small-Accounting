import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { toPdf } from "@/modules/exports/pdf";

async function read(pdf: Buffer) {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 });
  return { pages: doc.numPages, landscape: width > height, text: (await extractText(doc, { mergePages: true })).text };
}

describe("toPdf", () => {
  it("shows the business, title, period, amounts in dollars, and a page count", async () => {
    const pdf = await read(
      await toPdf(
        {
          title: "Profit & Loss (cash basis)",
          subtitle: "2026",
          columns: ["Account", "Category", "Amount"],
          rows: [
            { cells: ["Operating expenses", null, money("1200")] },
            { cells: ["Operating expenses", "Vehicle > Fuel", money("-34.5")], style: "detail" },
          ],
        },
        "Acme Services LLC",
        "Dec 3, 2026",
      ),
    );
    expect(pdf.landscape).toBe(false);
    for (const t of ["Acme Services LLC", "Profit & Loss (cash basis)", "2026", "$1,200.00", "Vehicle > Fuel", "-$34.50", "Generated Dec 3, 2026", "Page 1 of 1"]) {
      expect(pdf.text).toContain(t);
    }
    // The detail row's repeated account is left blank: the name appears once.
    expect(pdf.text.split("Operating expenses")).toHaveLength(2);
  });

  it("turns wide tables landscape and numbers every page", async () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({ cells: [`INV-${i}`, "Globex", "a", "b", "c", money("1")] }));
    const pdf = await read(await toPdf({ title: "Accounts Receivable", subtitle: "", columns: ["Invoice", "Customer", "A", "B", "C", "Balance"], rows }, "Acme", "Dec 3, 2026"));
    expect(pdf.landscape).toBe(true);
    expect(pdf.pages).toBeGreaterThan(1);
    expect(pdf.text).toContain(`Page ${pdf.pages} of ${pdf.pages}`);
  });
});
