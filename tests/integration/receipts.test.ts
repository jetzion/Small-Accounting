import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_RECEIPT_BYTES } from "@/modules/receipts/file-type";
import { receiptFile, ReceiptError, uploadReceipt } from "@/modules/receipts/receipts";
import { memoryStore } from "../memory-store";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let store: ReturnType<typeof memoryStore>;

const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.7\n${text}`);

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  store = memoryStore();
});

afterAll(() => testDb.$disconnect());

describe("uploadReceipt", () => {
  it("stores the file and records it with its detected type, size and hash", async () => {
    const { receipt, duplicates } = await uploadReceipt(testDb, store, { name: "lunch.pdf", bytes: pdf("lunch") }, userId);

    expect(receipt).toMatchObject({ fileName: "lunch.pdf", contentType: "application/pdf", size: 14, uploadedById: userId, expenseId: null });
    expect(receipt.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(receipt.pathname).toMatch(/^receipts\/[0-9a-f-]{36}\.pdf$/);
    expect(store.files.get(receipt.pathname)?.contentType).toBe("application/pdf");
    expect(duplicates).toEqual([]);
    expect(await testDb.auditLog.count({ where: { recordType: "receipt", recordId: receipt.id, action: "create" } })).toBe(1);
  });

  it("uses the file's contents, not its name, for the type", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
    const { receipt } = await uploadReceipt(testDb, store, { name: "scan.pdf", bytes: png }, userId);
    expect(receipt).toMatchObject({ contentType: "image/png", fileName: "scan.pdf" });
    expect(receipt.pathname).toMatch(/\.png$/);
  });

  it("accepts the same file again and reports the earlier copy", async () => {
    const first = await uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("same") }, userId);
    const second = await uploadReceipt(testDb, store, { name: "b.pdf", bytes: pdf("same") }, userId);

    expect(second.receipt.id).not.toBe(first.receipt.id);
    expect(second.receipt.sha256).toBe(first.receipt.sha256);
    expect(second.duplicates.map((r) => r.id)).toEqual([first.receipt.id]);
    expect(store.files.size).toBe(2);
  });

  it("refuses empty, oversized and unsupported files, storing nothing", async () => {
    const big = new Uint8Array(MAX_RECEIPT_BYTES + 1);
    big.set(pdf(""));
    const cases: [Uint8Array<ArrayBuffer>, string][] = [
      [new Uint8Array(), "The file is empty."],
      [big, "The file is larger than 4 MB."],
      [new TextEncoder().encode("<html>"), "Upload a PDF, JPG, PNG or HEIC file."],
    ];
    for (const [bytes, message] of cases) {
      await expect(uploadReceipt(testDb, store, { name: "x.pdf", bytes }, userId)).rejects.toThrow(new ReceiptError(message));
    }
    expect(await testDb.receipt.count()).toBe(0);
    expect(store.files.size).toBe(0);
  });

  it("records nothing when storing the file fails", async () => {
    const failing = { ...store, put: async () => Promise.reject(new Error("storage down")) };
    await expect(uploadReceipt(testDb, failing, { name: "a.pdf", bytes: pdf("a") }, userId)).rejects.toThrow("storage down");
    expect(await testDb.receipt.count()).toBe(0);
    expect(await testDb.auditLog.count({ where: { recordType: "receipt" } })).toBe(0);
  });
});

describe("receiptFile", () => {
  it("returns the stored bytes, and null for an unknown receipt", async () => {
    const { receipt } = await uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("bytes") }, userId);
    const found = await receiptFile(testDb, store, receipt.id);

    expect(found?.file).toMatchObject({ contentType: "application/pdf", size: 14 });
    expect(new TextDecoder().decode(await new Response(found!.file.stream).arrayBuffer())).toBe("%PDF-1.7\nbytes");
    expect(await receiptFile(testDb, store, crypto.randomUUID())).toBeNull();
  });
});
