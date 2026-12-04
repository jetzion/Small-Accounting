import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { categorySchema, createCategory } from "@/modules/purchases/categories";
import { createExpense, expenseSchema, expenseVoidSchema, voidExpense } from "@/modules/purchases/expenses";
import { MAX_RECEIPT_BYTES } from "@/modules/receipts/file-type";
import { attachReceipt, deleteReceipt, listReceipts, parseTarget, receiptFile, ReceiptError, targetValue, sameFileReceipts, similarExpenses, uploadReceipt } from "@/modules/receipts/receipts";
import { recordManualTransaction, voidManualTransaction } from "@/modules/banking/transactions";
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

/** A posted expense, and a voided one. */
async function expenses() {
  await seedChartOfAccounts(testDb);
  const checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
  const ledgerAccountId = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  const categoryId = (await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId }), userId)).id;
  const input = expenseSchema.parse({ expenseDate: "2026-03-05", vendorId: "", description: "Paper", categoryId, amount: "12", method: "card", bankAccountId: checking.id, reference: "", notes: "" });
  const posted = await createExpense(testDb, input, true, userId);
  const voided = await createExpense(testDb, input, true, userId);
  await voidExpense(testDb, voided.id, expenseVoidSchema.parse({ date: "2026-03-20", reason: "Twice" }), userId);
  return { posted, voided };
}

describe("attaching", () => {
  it("attaches on upload or later, detaches, and audits each change", async () => {
    const { posted } = await expenses();
    const onUpload = await uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("a"), attachTo: { expenseId: posted.id } }, userId);
    expect(onUpload.receipt.expenseId).toBe(posted.id);

    const { receipt } = await uploadReceipt(testDb, store, { name: "b.pdf", bytes: pdf("b") }, userId);
    expect((await attachReceipt(testDb, receipt.id, { expenseId: posted.id }, userId)).expenseId).toBe(posted.id);
    expect((await attachReceipt(testDb, receipt.id, null, userId)).expenseId).toBeNull();
    expect(await testDb.auditLog.count({ where: { recordType: "receipt", recordId: receipt.id, action: "update" } })).toBe(2);
  });

  it("refuses a voided or unknown expense, on upload and later", async () => {
    const { voided } = await expenses();
    const refused = new ReceiptError("Choose a draft or posted expense.");
    await expect(uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("a"), attachTo: { expenseId: voided.id } }, userId)).rejects.toThrow(refused);
    expect(store.files.size).toBe(0);

    const { receipt } = await uploadReceipt(testDb, store, { name: "b.pdf", bytes: pdf("b") }, userId);
    await expect(attachReceipt(testDb, receipt.id, { expenseId: voided.id }, userId)).rejects.toThrow(refused);
    await expect(attachReceipt(testDb, receipt.id, { expenseId: crypto.randomUUID() }, userId)).rejects.toThrow(refused);
  });
});

describe("listing", () => {
  it("lists newest first with the expense, and finds other copies of the same file", async () => {
    const { posted } = await expenses();
    const first = await uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("same"), attachTo: { expenseId: posted.id } }, userId);
    const other = await uploadReceipt(testDb, store, { name: "b.pdf", bytes: pdf("other") }, userId);
    const copy = await uploadReceipt(testDb, store, { name: "c.pdf", bytes: pdf("same") }, userId);

    const list = await listReceipts(testDb);
    expect(list.map((r) => r.fileName)).toEqual(["c.pdf", "b.pdf", "a.pdf"]);
    expect(list[2].expense?.description).toBe("Paper");
    const copies = await sameFileReceipts(testDb, copy.receipt);
    expect(copies.map((r) => r.id)).toEqual([first.receipt.id]);
    expect(copies[0].expense).toMatchObject({ id: posted.id, description: "Paper", status: "posted" });
    expect(await sameFileReceipts(testDb, other.receipt)).toEqual([]);
  });
});

describe("similarExpenses", () => {
  it("finds expenses, not void, of the same amount within 3 days of the receipt date, any vendor", async () => {
    const { posted } = await expenses();
    const ids = async (date: string | null, amount: string | null) => (await similarExpenses(testDb, date, amount)).map((e) => e.id);

    expect(await ids("2026-03-05", "12")).toEqual([posted.id]);
    expect(await ids("2026-03-08", "12.00")).toEqual([posted.id]);
    expect(await ids("2026-03-02", "12")).toEqual([posted.id]);
    expect(await ids("2026-03-09", "12")).toEqual([]);
    expect(await ids("2026-03-05", "12.01")).toEqual([]);
  });

  it("has nothing to compare without a date or a positive amount", async () => {
    await expenses();
    for (const [date, amount] of [[null, "12"], ["2026-03-05", null], ["2026-03-05", "-12"], ["2026-03-05", "12.345"]]) {
      expect(await similarExpenses(testDb, date, amount)).toEqual([]);
    }
  });
});

describe("deleteReceipt", () => {
  it("removes a receipt uploaded twice, with its readings and file, and keeps a copy in the audit log", async () => {
    const first = (await uploadReceipt(testDb, store, { name: "fuel.pdf", bytes: pdf("fuel") }, userId)).receipt;
    const again = (await uploadReceipt(testDb, store, { name: "fuel.pdf", bytes: pdf("fuel") }, userId)).receipt;
    await testDb.receiptExtraction.create({ data: { receiptId: again.id, model: "test", status: "failed", error: "Unreadable", warnings: [], createdById: userId } });

    await deleteReceipt(testDb, store, again.id, userId);

    expect((await testDb.receipt.findMany()).map((r) => r.id)).toEqual([first.id]);
    expect(await testDb.receiptExtraction.count()).toBe(0);
    expect([store.files.has(first.pathname), store.files.has(again.pathname)]).toEqual([true, false]);
    const log = await testDb.auditLog.findFirstOrThrow({ where: { action: "delete", recordType: "receipt", recordId: again.id } });
    expect(JSON.stringify(log.before)).toContain("Unreadable");
  });

  it("refuses a receipt attached to an expense, until it is detached", async () => {
    const { posted } = await expenses();
    const { receipt } = await uploadReceipt(testDb, store, { name: "paper.pdf", bytes: pdf("paper"), attachTo: { expenseId: posted.id } }, userId);
    await expect(deleteReceipt(testDb, store, receipt.id, userId)).rejects.toThrow("attached to an expense or transaction. Detach it first.");
    expect(store.files.has(receipt.pathname)).toBe(true);

    await attachReceipt(testDb, receipt.id, null, userId);
    await deleteReceipt(testDb, store, receipt.id, userId);
    expect(await testDb.receipt.count()).toBe(0);
  });
});

describe("receipts on transactions", () => {
  async function transaction() {
    await seedChartOfAccounts(testDb);
    const checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
    return recordManualTransaction(testDb, { type: "owner_contribution", txnDate: new Date("2026-02-01"), amount: money("500"), toBankAccountId: checking.id }, userId);
  }

  it("attaches on upload or later, moves between an expense and a transaction, and blocks delete until detached", async () => {
    const txn = await transaction();
    const { posted } = await expenses();
    const onUpload = (await uploadReceipt(testDb, store, { name: "deposit.pdf", bytes: pdf("deposit"), attachTo: { manualTransactionId: txn.id } }, userId)).receipt;
    expect([onUpload.manualTransactionId, onUpload.expenseId]).toEqual([txn.id, null]);
    await expect(deleteReceipt(testDb, store, onUpload.id, userId)).rejects.toThrow("Detach it first.");

    const moved = await attachReceipt(testDb, onUpload.id, { expenseId: posted.id }, userId);
    expect([moved.manualTransactionId, moved.expenseId]).toEqual([null, posted.id]);
    const back = await attachReceipt(testDb, onUpload.id, parseTarget(`transaction:${txn.id}`), userId);
    expect([back.manualTransactionId, back.expenseId, targetValue(back)]).toEqual([txn.id, null, `transaction:${txn.id}`]);
  });

  it("refuses a voided transaction", async () => {
    const txn = await transaction();
    await voidManualTransaction(testDb, txn.id, new Date("2026-02-05"), "Mistake", userId);
    const { receipt } = await uploadReceipt(testDb, store, { name: "a.pdf", bytes: pdf("a") }, userId);
    await expect(attachReceipt(testDb, receipt.id, { manualTransactionId: txn.id }, userId)).rejects.toThrow("Choose a transaction that is not void.");
  });
});
