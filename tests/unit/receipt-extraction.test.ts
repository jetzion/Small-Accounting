import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkExtraction, receiptExtractionSchema, receiptJsonSchema, type ReceiptExtractionResult } from "@/modules/receipts/extraction-schema";
import { filePart } from "@/modules/receipts/extraction";

const today = new Date("2026-12-03");
const recorded = (file: string) => JSON.parse(readFileSync(`tests/fixtures/${file}.reply.json`, "utf8")).choices[0].message.content as string;

const good: ReceiptExtractionResult = {
  vendorName: "Paper & Ink",
  transactionDate: "2026-11-28",
  subtotal: "45.50",
  taxAmount: "3.75",
  totalAmount: "49.25",
  paymentMethod: "VISA",
  lastFourDigits: "1234",
  description: "Paper and toner",
  lineItems: [
    { description: "Paper", quantity: 2, amount: "20.00" },
    { description: "Toner", quantity: null, amount: "25.50" },
  ],
  confidence: 0.95,
  warnings: [],
};

describe("receiptExtractionSchema", () => {
  it("accepts the recorded model replies for the PNG and PDF receipts", () => {
    for (const file of ["receipt.png", "receipt.pdf"]) {
      const parsed = receiptExtractionSchema.parse(JSON.parse(recorded(file)));
      expect(parsed).toMatchObject({ vendorName: "PAPER & INK SUPPLY CO.", transactionDate: "2026-11-28", subtotal: "45.50", taxAmount: "3.75", totalAmount: "49.25", lastFourDigits: "1234" });
      expect(checkExtraction(parsed, today)).toEqual([]);
    }
  });

  it("rejects numbers for amounts, invented fields and a confidence above 1", () => {
    expect(receiptExtractionSchema.safeParse({ ...good, totalAmount: 49.25 }).success).toBe(false);
    expect(receiptExtractionSchema.safeParse({ ...good, totalAmount: "$49.25" }).success).toBe(false);
    expect(receiptExtractionSchema.safeParse({ ...good, extra: "x" }).success).toBe(false);
    expect(receiptExtractionSchema.safeParse({ ...good, confidence: 1.5 }).success).toBe(false);
  });

  it("sends a strict JSON schema: every field required, no others allowed, nulls where a value may be missing", () => {
    const schema = receiptJsonSchema as { required: string[]; additionalProperties: boolean; properties: Record<string, { anyOf?: { type: string }[] }> };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(Object.keys(good));
    expect(schema.properties.totalAmount.anyOf?.map((t) => t.type)).toEqual(["string", "null"]);
  });
});

describe("checkExtraction", () => {
  it("passes a receipt that adds up", () => {
    expect(checkExtraction(good, today)).toEqual([]);
  });

  it("flags a subtotal and tax that do not make the total, and items that do not make the subtotal", () => {
    expect(checkExtraction({ ...good, totalAmount: "50.25" }, today)).toEqual([
      "Subtotal $45.50 plus tax $3.75 is $49.25, not the total $50.25. Check for tips, fees or discounts.",
    ]);
    expect(checkExtraction({ ...good, lineItems: [{ description: "Paper", quantity: 2, amount: "20.00" }] }, today)).toEqual(["Line items add up to $20.00, not $45.50."]);
  });

  it("compares items with the total when there is no subtotal or tax, and skips items without amounts", () => {
    const noSubtotal = { ...good, subtotal: null, taxAmount: null, totalAmount: "45.50" };
    expect(checkExtraction(noSubtotal, today)).toEqual([]);
    expect(checkExtraction({ ...noSubtotal, totalAmount: "46.00" }, today)).toEqual(["Line items add up to $45.50, not $46.00."]);
    expect(checkExtraction({ ...good, lineItems: [{ description: "Paper", quantity: null, amount: null }] }, today)).toEqual([]);
  });

  it("flags a missing total or date, a future date, and low confidence", () => {
    expect(checkExtraction({ ...good, totalAmount: null, transactionDate: null, confidence: 0.4 }, today)).toEqual([
      "No total found on the receipt.",
      "No date found on the receipt.",
      "Low confidence: check every field.",
    ]);
    expect(checkExtraction({ ...good, transactionDate: "2026-12-04" }, today)).toEqual(["The receipt date is in the future."]);
  });
});

describe("filePart", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7");

  it("sends PDFs as file parts and JPEG/PNG as image data URLs", () => {
    expect(filePart(bytes, "application/pdf")).toEqual({ type: "file", file: { filename: "receipt.pdf", file_data: "data:application/pdf;base64,JVBERi0xLjc=" } });
    expect(filePart(bytes, "image/png")).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,JVBERi0xLjc=" } });
  });

  it("refuses HEIC, which the models do not read", () => {
    expect(() => filePart(bytes, "image/heic")).toThrow("AI reading supports PDF, JPG and PNG receipts.");
  });
});
