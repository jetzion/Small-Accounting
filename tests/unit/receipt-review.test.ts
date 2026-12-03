import { describe, expect, it } from "vitest";
import type { ReceiptExtraction } from "@/generated/prisma/client";
import { methodFor, needsReview, prefill } from "@/modules/receipts/review";

const CAT = "11111111-1111-4111-8111-111111111111";
const reading = (over: Partial<ReceiptExtraction> = {}): ReceiptExtraction =>
  ({
    status: "succeeded",
    warnings: [],
    vendorId: "22222222-2222-4222-8222-222222222222",
    categoryId: CAT,
    result: { transactionDate: "2026-11-28", totalAmount: "49.25", description: "Paper and toner", vendorName: "Paper & Ink", paymentMethod: "VISA" },
    ...over,
  }) as ReceiptExtraction;

describe("methodFor", () => {
  it("maps what the receipt prints to a payment method", () => {
    expect([null, "VISA", "Mastercard Debit", "AMEX", "Cash", "CHECK #1001", "ACH", "Wire transfer", "Gift card", "Store credit", "Venmo"].map(methodFor)).toEqual([
      "card", "card", "card", "card", "cash", "check", "ach", "wire", "card", "card", "other",
    ]);
  });
});

describe("needsReview", () => {
  it("is needed for a failed reading or one with warnings, not for a clean one or none", () => {
    expect(needsReview(reading())).toBe(false);
    expect(needsReview(reading({ warnings: ["Low confidence: check every field."] }))).toBe(true);
    expect(needsReview(reading({ status: "failed" }))).toBe(true);
    expect(needsReview(null)).toBe(false);
  });
});

describe("prefill", () => {
  it("fills the expense from the reading", () => {
    expect(prefill(reading(), "2026-12-03", new Set([CAT]))).toEqual({
      expenseDate: "2026-11-28",
      vendorId: "22222222-2222-4222-8222-222222222222",
      description: "Paper and toner",
      categoryId: CAT,
      amount: "49.25",
      method: "card",
    });
  });

  it("leaves blanks for what is missing, a category no longer usable, a failed reading or none", () => {
    const sparse = reading({ vendorId: null, result: { transactionDate: null, totalAmount: null, description: null, vendorName: "Shop", paymentMethod: "Cash" } as never });
    expect(prefill(sparse, "2026-12-03", new Set())).toEqual({ expenseDate: "2026-12-03", vendorId: "", description: "Shop", categoryId: "", amount: "", method: "cash" });
    const blank = { expenseDate: "2026-12-03", vendorId: "", description: "", categoryId: "", amount: "", method: "card" };
    expect(prefill(reading({ status: "failed", result: null, vendorId: null, categoryId: null }), "2026-12-03", new Set([CAT]))).toEqual(blank);
    expect(prefill(null, "2026-12-03", new Set([CAT]))).toEqual(blank);
  });
});
