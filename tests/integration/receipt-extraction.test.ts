import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AiError, type AiReply } from "@/lib/openrouter";
import { extractReceipt, latestExtraction, type ReceiptReader } from "@/modules/receipts/extraction";
import { uploadReceipt } from "@/modules/receipts/receipts";
import { memoryStore } from "../memory-store";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let store: ReturnType<typeof memoryStore>;
const today = new Date("2026-12-03");

const recordedRaw = JSON.parse(readFileSync("tests/fixtures/receipt.png.reply.json", "utf8"));
const recorded: AiReply = { model: recordedRaw.model, raw: recordedRaw, content: recordedRaw.choices[0].message.content };
const answering = (reply: AiReply): ReceiptReader => async () => reply;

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
    const read: ReceiptReader = async (file) => ((sent = file), recorded);

    const x = await extractReceipt(testDb, store, receipt.id, userId, today, read);
    expect(sent?.contentType).toBe("image/png");
    expect(Buffer.from(sent!.bytes).equals(readFileSync("tests/fixtures/receipt.png"))).toBe(true);
    expect(x).toMatchObject({ status: "succeeded", model: "anthropic/claude-haiku-5.5", warnings: [], error: null, createdById: userId });
    expect(x.confidence?.toFixed(2)).toBe("0.97");
    expect(x.result).toMatchObject({ vendorName: "PAPER & INK SUPPLY CO.", totalAmount: "49.25" });
    expect((x.raw as { id: string }).id).toBe(recordedRaw.id);
  });

  it("adds the model's own warnings to the checks", async () => {
    const receipt = await upload();
    const content = JSON.stringify({ ...JSON.parse(recorded.content), totalAmount: "50.00", warnings: ["Receipt is cut off at the bottom."] });
    const x = await extractReceipt(testDb, store, receipt.id, userId, today, answering({ ...recorded, content }));
    expect(x.warnings).toEqual(["Receipt is cut off at the bottom.", "Subtotal $45.50 plus tax $3.75 is $49.25, not the total $50.00. Check for tips, fees or discounts."]);
  });

  it("records a refusal with the provider's reply, and an answer that is not the expected JSON", async () => {
    const receipt = await upload();
    const refusing: ReceiptReader = async () => Promise.reject(new AiError("The AI service refused the request (HTTP 402).", { error: "credits" }));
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
    const broken: ReceiptReader = async () => Promise.reject(new Error("bug"));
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
