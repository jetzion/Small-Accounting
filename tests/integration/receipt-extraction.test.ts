import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AiError, type AiReply } from "@/lib/openrouter";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { categorySchema, createCategory, setCategoryActive } from "@/modules/purchases/categories";
import { createExpense, expenseSchema } from "@/modules/purchases/expenses";
import { createVendor, vendorSchema } from "@/modules/purchases/vendors";
import { extractReceipt, latestExtraction, type ReceiptAi } from "@/modules/receipts/extraction";
import { uploadReceipt } from "@/modules/receipts/receipts";
import { memoryStore } from "../memory-store";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let store: ReturnType<typeof memoryStore>;
const today = new Date("2026-12-03");

const recordedRaw = JSON.parse(readFileSync("tests/fixtures/receipt.png.reply.json", "utf8"));
const recorded: AiReply = { model: recordedRaw.model, raw: recordedRaw, content: recordedRaw.choices[0].message.content };
const NO_CATEGORY = "No category suggested: choose one.";
const noChoice: ReceiptAi["choose"] = async () => null;
/** Fake AI: `read` answers with `reply`; `choose` suggests nothing unless given. */
const answering = (reply: AiReply, choose = noChoice): ReceiptAi => ({ read: async () => reply, choose });
const reading = (read: ReceiptAi["read"]): ReceiptAi => ({ read, choose: noChoice });

async function upload(name = "receipt.png", bytes = new Uint8Array(readFileSync("tests/fixtures/receipt.png"))) {
  return (await uploadReceipt(testDb, store, { name, bytes }, userId)).receipt;
}

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  store = memoryStore();
});

afterAll(() => testDb.$disconnect());

describe("extractReceipt", () => {
  it("sends the stored file and records the validated result, raw reply, confidence and checks", async () => {
    const receipt = await upload();
    let sent: { bytes: Uint8Array; contentType: string } | undefined;
    const x = await extractReceipt(testDb, store, receipt.id, userId, today, reading(async (file) => ((sent = file), recorded)));
    expect(sent?.contentType).toBe("image/png");
    expect(Buffer.from(sent!.bytes).equals(readFileSync("tests/fixtures/receipt.png"))).toBe(true);
    expect(x).toMatchObject({ status: "succeeded", model: "anthropic/claude-haiku-5.5", warnings: [NO_CATEGORY], error: null, createdById: userId });
    expect(x.confidence?.toFixed(2)).toBe("0.97");
    expect(x.result).toMatchObject({ vendorName: "PAPER & INK SUPPLY CO.", totalAmount: "49.25" });
    expect((x.raw as { id: string }).id).toBe(recordedRaw.id);
  });

  it("adds the model's own warnings to the checks", async () => {
    const receipt = await upload();
    const content = JSON.stringify({ ...JSON.parse(recorded.content), totalAmount: "50.00", warnings: ["Receipt is cut off at the bottom."] });
    const x = await extractReceipt(testDb, store, receipt.id, userId, today, answering({ ...recorded, content }));
    expect(x.warnings).toEqual(["Receipt is cut off at the bottom.", "Subtotal $45.50 plus tax $3.75 is $49.25, not the total $50.00. Check for tips, fees or discounts.", NO_CATEGORY]);
  });

  it("records a refusal with the provider's reply, and an answer that is not the expected JSON", async () => {
    const receipt = await upload();
    const refusing = reading(async () => Promise.reject(new AiError("The AI service refused the request (HTTP 402).", { error: "credits" })));
    expect(await extractReceipt(testDb, store, receipt.id, userId, today, refusing)).toMatchObject({
      status: "failed",
      error: "The AI service refused the request (HTTP 402).",
      raw: { error: "credits" },
      result: null,
    });

    for (const content of ["not json", '{"vendorName":"x"}']) {
      expect(await extractReceipt(testDb, store, receipt.id, userId, today, answering({ ...recorded, content }))).toMatchObject({
        status: "failed",
        error: "The AI answer did not have the expected fields. Try again or enter the receipt by hand.",
      });
    }
  });

  it("records HEIC receipts as unreadable without calling the service", async () => {
    const heic = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypheic"), 0, 0]);
    const receipt = await upload("photo.heic", heic);
    const x = await extractReceipt(testDb, store, receipt.id, userId, today);
    expect(x).toMatchObject({ status: "failed", error: "AI reading supports PDF, JPG and PNG receipts. Enter this one by hand, or upload it as JPG or PDF." });
  });

  it("records a file missing from storage", async () => {
    const receipt = await upload();
    store.files.clear();
    expect(await extractReceipt(testDb, store, receipt.id, userId, today, answering(recorded))).toMatchObject({ status: "failed", error: "The receipt file could not be found in storage." });
  });

  it("does not hide unexpected errors", async () => {
    const receipt = await upload();
    const broken = reading(async () => Promise.reject(new Error("bug")));
    await expect(extractReceipt(testDb, store, receipt.id, userId, today, broken)).rejects.toThrow("bug");
    expect(await testDb.receiptExtraction.count()).toBe(0);
  });
});

describe("latestExtraction", () => {
  it("returns the newest reading, or null", async () => {
    const receipt = await upload();
    expect(await latestExtraction(testDb, receipt.id)).toBeNull();
    await extractReceipt(testDb, store, receipt.id, userId, today, answering({ ...recorded, content: "not json" }));
    const second = await extractReceipt(testDb, store, receipt.id, userId, today, answering(recorded));
    expect((await latestExtraction(testDb, receipt.id))?.id).toBe(second.id);
  });
});

/** Supplies (with past expenses from Paper & Ink), Travel, and an inactive Old category. */
async function books() {
  await seedChartOfAccounts(testDb);
  const checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
  const account = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  const category = async (name: string) => (await createCategory(testDb, categorySchema.parse({ name, parentId: "", description: "", ledgerAccountId: account }), userId)).id;
  const [supplies, travel, old] = [await category("Supplies"), await category("Travel"), await category("Old")];
  await setCategoryActive(testDb, old, false, userId);
  const blank = { contactName: "", email: "", phone: "", address: "", taxId: "", termsDays: "", notes: "" };
  const vendor = (await createVendor(testDb, vendorSchema.parse({ name: "Paper and Ink Supply", ...blank }), userId)).id;
  const expense = (categoryId: string, status: "draft" | "posted") =>
    createExpense(testDb, expenseSchema.parse({ expenseDate: "2026-11-01", vendorId: vendor, description: "Paper", categoryId, amount: "10", method: "card", bankAccountId: checking.id, reference: "", notes: "" }), status === "posted", userId);
  return { supplies, travel, old, vendor, expense };
}

describe("vendor and category", () => {
  it("matches the vendor and suggests its most used category without asking the AI", async () => {
    const { supplies, travel, vendor, expense } = await books();
    for (const c of [supplies, supplies, supplies, travel]) await expense(c, "posted");
    await expense(travel, "draft");
    const choose = async () => Promise.reject(new Error("must not be asked"));

    const x = await extractReceipt(testDb, store, (await upload()).id, userId, today, answering(recorded, choose));
    expect(x).toMatchObject({ vendorId: vendor, categoryId: supplies, categorySource: "history", categoryReason: "Used for 3 of 4 earlier expenses and bill lines from this vendor." });
    // 3/4 scaled by 4/5: mixed history stays below the review threshold.
    expect(x.warnings).toEqual(["Low confidence in the suggested category: check it."]);
    expect(x.categoryConfidence?.toFixed(2)).toBe("0.60");
  });

  it("flags a suggestion from too little history", async () => {
    const { supplies, expense } = await books();
    await expense(supplies, "posted");
    const x = await extractReceipt(testDb, store, (await upload()).id, userId, today, answering(recorded));
    expect(x.categoryConfidence?.toFixed(2)).toBe("0.50");
    expect(x.warnings).toEqual(["Low confidence in the suggested category: check it."]);
  });

  it("counts open bill lines as history, not draft bills", async () => {
    const { travel, vendor } = await books();
    const bill = (status: "draft" | "open") =>
      testDb.vendorBill.create({
        data: {
          vendorId: vendor, billDate: new Date("2026-11-01"), dueDate: new Date("2026-12-01"), total: money("30"), status,
          openedAt: status === "open" ? new Date() : null,
          items: { create: [1, 2, 3].map((position) => ({ position, description: "Trip", categoryId: travel, amount: money("10") })) },
        },
      });
    await bill("draft");
    expect((await extractReceipt(testDb, store, (await upload()).id, userId, today, answering(recorded))).categoryId).toBeNull();
    await bill("open");
    const x = await extractReceipt(testDb, store, (await upload()).id, userId, today, answering(recorded));
    expect(x).toMatchObject({ categoryId: travel, categorySource: "history", categoryReason: "Used for 3 of 3 earlier expenses and bill lines from this vendor." });
  });

  it("asks the AI, offering only usable categories, when the vendor has no history", async () => {
    const { travel, vendor } = await books();
    let offered: string[] = [];
    const choose: ReceiptAi["choose"] = async (receipt, options) => {
      offered = options.map((o) => o.label);
      return { categoryId: travel, source: "ai", confidence: 0.9, reason: `${receipt.vendorName} sells travel` };
    };
    const x = await extractReceipt(testDb, store, (await upload()).id, userId, today, answering(recorded, choose));
    expect(offered).toEqual(["Supplies", "Travel"]);
    expect(x).toMatchObject({ vendorId: vendor, categoryId: travel, categorySource: "ai", categoryReason: "PAPER & INK SUPPLY CO. sells travel", warnings: [] });
  });

  it("keeps the reading when the category request fails, and says why", async () => {
    await books();
    const choose = async () => Promise.reject(new AiError("The AI service could not be reached or did not answer in time."));
    const content = JSON.stringify({ ...JSON.parse(recorded.content), vendorName: "Unknown Store" });
    const x = await extractReceipt(testDb, store, (await upload()).id, userId, today, answering({ ...recorded, content }, choose));
    expect(x).toMatchObject({ status: "succeeded", vendorId: null, categoryId: null, categorySource: null });
    expect(x.warnings).toEqual(["No category suggested: The AI service could not be reached or did not answer in time."]);
  });
});
