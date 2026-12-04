import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { seedChartOfAccounts } from "@/modules/accounting/chart";
import { createBankAccount } from "@/modules/banking/accounts";
import { categorySchema, createCategory, setCategoryActive } from "@/modules/purchases/categories";
import { ExpenseError, expenseSchema } from "@/modules/purchases/expenses";
import { attachReceipt, ReceiptError, uploadReceipt } from "@/modules/receipts/receipts";
import { approveReceipt, rejectReceipt } from "@/modules/receipts/review";
import { memoryStore } from "../memory-store";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
let input: ReturnType<typeof expenseSchema.parse>;
let categoryId: string;

const upload = async (text = "receipt") =>
  (await uploadReceipt(testDb, memoryStore(), { name: "r.pdf", bytes: new TextEncoder().encode(`%PDF-1.7 ${text}`) }, userId)).receipt;
const reading = (receiptId: string, warnings: string[] = []) =>
  testDb.receiptExtraction.create({ data: { receiptId, model: "m", status: "succeeded", result: {}, warnings, confidence: money("0.9"), createdById: userId } });

beforeEach(async () => {
  await resetDb();
  userId = await createTestUser();
  await seedChartOfAccounts(testDb);
  const checking = await createBankAccount(testDb, { name: "Checking", kind: "checking", openingBalance: money("0"), openingBalanceDate: new Date("2026-01-01") }, userId);
  const ledgerAccountId = (await testDb.ledgerAccount.findUniqueOrThrow({ where: { code: "6000" } })).id;
  categoryId = (await createCategory(testDb, categorySchema.parse({ name: "Supplies", parentId: "", description: "", ledgerAccountId }), userId)).id;
  input = expenseSchema.parse({ expenseDate: "2026-11-28", vendorId: "", description: "Paper and toner", categoryId, amount: "49.25", method: "card", bankAccountId: checking.id, reference: "", notes: "" });
});

afterAll(() => testDb.$disconnect());

describe("approveReceipt", () => {
  it("creates and posts the expense, attaches the receipt and audits the approval with the reading used", async () => {
    const receipt = await upload();
    const x = await reading(receipt.id);
    const expense = await approveReceipt(testDb, receipt.id, input, true, false, userId);

    expect(expense).toMatchObject({ status: "posted", description: "Paper and toner", categoryId });
    expect(expense.amount.toFixed(2)).toBe("49.25");
    expect(await testDb.journalEntry.count({ where: { sourceType: "expense", sourceId: expense.id } })).toBe(1);
    expect((await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).expenseId).toBe(expense.id);
    const log = await testDb.auditLog.findFirstOrThrow({ where: { recordType: "receipt", recordId: receipt.id, reason: "Approved as an expense" } });
    expect(log.after).toMatchObject({ expenseId: expense.id, approvedReadingId: x.id });
  });

  it("saves a draft when not posting, and needs no confirmation without an AI reading", async () => {
    const receipt = await upload();
    expect((await approveReceipt(testDb, receipt.id, input, false, false, userId)).status).toBe("draft");
  });

  it("requires confirmation that a reading with warnings was checked", async () => {
    const receipt = await upload();
    await reading(receipt.id, ["Low confidence: check every field."]);
    await expect(approveReceipt(testDb, receipt.id, input, true, false, userId)).rejects.toThrow(
      new ReceiptError("Check every field against the receipt, then tick the box to confirm."),
    );
    expect(await testDb.expense.count()).toBe(0);
    expect((await approveReceipt(testDb, receipt.id, input, true, true, userId)).status).toBe("posted");
  });

  it("saves nothing when the expense rules refuse it", async () => {
    const receipt = await upload();
    await setCategoryActive(testDb, categoryId, false, userId);
    await expect(approveReceipt(testDb, receipt.id, input, true, false, userId)).rejects.toThrow(ExpenseError);
    expect(await testDb.expense.count()).toBe(0);
    expect((await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).expenseId).toBeNull();
  });

  it("approves a receipt once, even when two approvals race", async () => {
    const receipt = await upload();
    const results = await Promise.allSettled([1, 2].map(() => approveReceipt(testDb, receipt.id, input, true, false, userId)));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toEqual(new ReceiptError("This receipt is already attached to an expense or transaction."));
    expect(await testDb.expense.count()).toBe(1);
  });
});

describe("rejectReceipt", () => {
  it("marks the receipt rejected with its reason; approving or attaching later clears it", async () => {
    const receipt = await upload();
    expect(await rejectReceipt(testDb, receipt.id, "Personal purchase", userId)).toMatchObject({ rejectReason: "Personal purchase" });
    expect((await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).rejectedAt).not.toBeNull();

    const expense = await approveReceipt(testDb, receipt.id, input, false, false, userId);
    expect(await testDb.receipt.findUniqueOrThrow({ where: { id: receipt.id } })).toMatchObject({ expenseId: expense.id, rejectedAt: null, rejectReason: null });

    const other = await upload("other");
    await rejectReceipt(testDb, other.id, null, userId);
    expect(await attachReceipt(testDb, other.id, { expenseId: expense.id }, userId)).toMatchObject({ rejectedAt: null });
  });

  it("refuses an attached receipt", async () => {
    const receipt = await upload();
    await approveReceipt(testDb, receipt.id, input, false, false, userId);
    await expect(rejectReceipt(testDb, receipt.id, null, userId)).rejects.toThrow(new ReceiptError("Detach the receipt before rejecting it."));
  });
});
