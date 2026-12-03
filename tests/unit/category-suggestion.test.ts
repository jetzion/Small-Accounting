import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { suggestWithAi } from "@/modules/receipts/category-suggestion";
import type { ReceiptExtractionResult } from "@/modules/receipts/extraction-schema";

const receipt: ReceiptExtractionResult = {
  vendorName: "Shell",
  transactionDate: "2026-11-28",
  subtotal: null,
  taxAmount: null,
  totalAmount: "60.00",
  paymentMethod: "VISA",
  lastFourDigits: "1234",
  description: "Fuel",
  lineItems: [{ description: "Unleaded 15 gal", quantity: 15, amount: "60.00" }],
  confidence: 0.9,
  warnings: [],
};
const options = [
  { id: "11111111-1111-4111-8111-111111111111", label: "Auto > Fuel", description: "Gas for company vehicles" },
  { id: "22222222-2222-4222-8222-222222222222", label: "Supplies", description: null },
];
const answer = (content: object) => vi.fn(async () => new Response(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify(content) } }] })));

beforeEach(() => vi.stubEnv("OPENROUTER_API_KEY", "test-key"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("suggestWithAi", () => {
  it("sends the receipt's text and the categories, never the file, and limits the answer to their ids", async () => {
    const fetch = answer({ categoryId: options[0].id, confidence: 0.92, reason: "Fuel purchase." });
    vi.stubGlobal("fetch", fetch);

    expect(await suggestWithAi(receipt, options)).toEqual({ categoryId: options[0].id, source: "ai", confidence: 0.92, reason: "Fuel purchase." });
    const body = JSON.parse((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    const parts = body.messages[1].content as { type: string; text: string }[];
    expect(parts.map((p) => p.type)).toEqual(["text"]);
    expect(parts[0].text).toContain('"items":["Unleaded 15 gal"]');
    expect(parts[0].text).toContain(`${options[0].id} | Auto > Fuel | Gas for company vehicles`);
    expect(parts[0].text).not.toContain("1234");
    expect(body.response_format.json_schema.schema.properties.categoryId.anyOf[0].enum).toEqual(options.map((o) => o.id));
  });

  it("suggests nothing when no category fits, the answer names another id, or there are no categories", async () => {
    vi.stubGlobal("fetch", answer({ categoryId: null, confidence: 0.2, reason: "Nothing fits." }));
    expect(await suggestWithAi(receipt, options)).toBeNull();
    vi.stubGlobal("fetch", answer({ categoryId: "33333333-3333-4333-8333-333333333333", confidence: 0.9, reason: "Made up." }));
    expect(await suggestWithAi(receipt, options)).toBeNull();
    expect(await suggestWithAi(receipt, [])).toBeNull();
  });
});
