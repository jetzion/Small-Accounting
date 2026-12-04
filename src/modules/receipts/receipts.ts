import type { Prisma, PrismaClient, Receipt } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { money } from "@/lib/money";
import type { FileStore, StoredFile } from "@/lib/file-store";
import { detectReceiptType, MAX_RECEIPT_BYTES, sha256Hex } from "./file-type";

/** A receipt rule was violated. The message is safe to show to the user. */
export class ReceiptError extends Error {
  name = "ReceiptError";
}

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/heif": "heif",
};

export interface UploadedReceipt {
  receipt: Receipt;
  /** Earlier receipts with the same file contents, oldest first. */
  duplicates: Receipt[];
}

export interface ReceiptUpload {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Attach to this expense on upload. */
  expenseId?: string;
}

/**
 * Store a receipt file and record it. The file type comes from its contents.
 * A file already uploaded is accepted and its earlier copies are returned.
 */
export async function uploadReceipt(db: PrismaClient, store: FileStore, file: ReceiptUpload, userId: string): Promise<UploadedReceipt> {
  if (file.bytes.length === 0) throw new ReceiptError("The file is empty.");
  if (file.bytes.length > MAX_RECEIPT_BYTES) throw new ReceiptError("The file is larger than 4 MB.");
  const contentType = detectReceiptType(file.bytes);
  if (!contentType) throw new ReceiptError("Upload a PDF, JPG, PNG or HEIC file.");

  const sha256 = await sha256Hex(file.bytes);
  const pathname = `receipts/${crypto.randomUUID()}.${EXTENSIONS[contentType]}`;
  return db.$transaction(async (tx) => {
    if (file.expenseId) await assertAttachable(tx, file.expenseId);
    const duplicates = await tx.receipt.findMany({ where: { sha256 }, orderBy: { createdAt: "asc" } });
    const receipt = await tx.receipt.create({
      data: { fileName: file.name.slice(0, 255), contentType, size: file.bytes.length, sha256, pathname, uploadedById: userId, expenseId: file.expenseId },
    });
    await audit(tx, { userId, action: "create", recordType: "receipt", recordId: receipt.id, after: receipt });
    await store.put(pathname, file.bytes, contentType);
    return { receipt, duplicates };
  });
}

/** The receipt and its file; null when either is missing. */
export async function receiptFile(db: PrismaClient, store: FileStore, id: string): Promise<{ receipt: Receipt; file: StoredFile } | null> {
  const receipt = await db.receipt.findUnique({ where: { id } });
  const file = receipt && (await store.get(receipt.pathname));
  return receipt && file ? { receipt, file } : null;
}

/** Receipts can be attached to draft and posted expenses, not voided ones. */
async function assertAttachable(tx: Prisma.TransactionClient, expenseId: string): Promise<void> {
  const expense = await tx.expense.findUnique({ where: { id: expenseId }, select: { status: true } });
  if (!expense || expense.status === "void") throw new ReceiptError("Choose a draft or posted expense.");
}

/** Attach the receipt to an expense, clearing any rejection, or detach it (expenseId null). */
export async function attachReceipt(db: PrismaClient, id: string, expenseId: string | null, userId: string): Promise<Receipt> {
  return db.$transaction(async (tx) => {
    if (expenseId) await assertAttachable(tx, expenseId);
    const before = await tx.receipt.findUniqueOrThrow({ where: { id } });
    const after = await tx.receipt.update({ where: { id }, data: expenseId ? { expenseId, rejectedAt: null, rejectReason: null } : { expenseId } });
    await audit(tx, { userId, action: "update", recordType: "receipt", recordId: id, before, after });
    return after;
  });
}

/**
 * Delete a receipt uploaded by mistake (e.g. twice), with its AI readings; the audit log keeps a copy.
 * Refused while it is attached to an expense. The file is removed after the records are.
 */
export async function deleteReceipt(db: PrismaClient, store: FileStore, id: string, userId: string): Promise<void> {
  const receipt = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM receipts WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.receipt.findUniqueOrThrow({ where: { id }, include: { extractions: true } });
    if (before.expenseId) throw new ReceiptError("This receipt is attached to an expense. Detach it first.");
    await tx.receiptExtraction.deleteMany({ where: { receiptId: id } });
    await tx.receipt.delete({ where: { id } });
    await audit(tx, { userId, action: "delete", recordType: "receipt", recordId: id, before, reason: "Uploaded by mistake" });
    return before;
  });
  await store.delete(receipt.pathname);
}

/** Newest first, with the attached expense. */
export function listReceipts(db: PrismaClient) {
  return db.receipt.findMany({
    include: { expense: { select: { id: true, description: true, expenseDate: true, amount: true } } },
    orderBy: { createdAt: "desc" },
  });
}

/** Other receipts with the same file contents, oldest first, with the expense each is attached to. */
export function sameFileReceipts(db: PrismaClient, receipt: Pick<Receipt, "id" | "sha256">) {
  return db.receipt.findMany({
    where: { sha256: receipt.sha256, id: { not: receipt.id } },
    include: { expense: { select: { id: true, description: true, expenseDate: true, amount: true, status: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Days either side of the receipt date in which an expense of the same amount may be the same purchase. */
export const SIMILAR_WINDOW_DAYS = 3;

/**
 * Expenses, not void, of exactly `amount` dated within SIMILAR_WINDOW_DAYS of `date`, any vendor:
 * possibly this purchase entered already. Nothing to compare (no date or amount): none.
 */
export function similarExpenses(db: PrismaClient, date: string | null, amount: string | null) {
  if (!date || !amount || !/^\d+(\.\d{1,2})?$/.test(amount)) return Promise.resolve([]);
  const day = 86_400_000;
  const at = new Date(date).getTime();
  return db.expense.findMany({
    where: {
      status: { not: "void" },
      amount: money(amount),
      expenseDate: { gte: new Date(at - SIMILAR_WINDOW_DAYS * day), lte: new Date(at + SIMILAR_WINDOW_DAYS * day) },
    },
    include: { vendor: { select: { name: true } } },
    orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
  });
}
