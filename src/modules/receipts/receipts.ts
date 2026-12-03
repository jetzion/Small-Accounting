import type { PrismaClient, Receipt } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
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

/**
 * Store a receipt file and record it. The file type comes from its contents.
 * A file already uploaded is accepted and its earlier copies are returned.
 */
export async function uploadReceipt(
  db: PrismaClient,
  store: FileStore,
  file: { name: string; bytes: Uint8Array<ArrayBuffer> },
  userId: string,
): Promise<UploadedReceipt> {
  if (file.bytes.length === 0) throw new ReceiptError("The file is empty.");
  if (file.bytes.length > MAX_RECEIPT_BYTES) throw new ReceiptError("The file is larger than 4 MB.");
  const contentType = detectReceiptType(file.bytes);
  if (!contentType) throw new ReceiptError("Upload a PDF, JPG, PNG or HEIC file.");

  const sha256 = await sha256Hex(file.bytes);
  const pathname = `receipts/${crypto.randomUUID()}.${EXTENSIONS[contentType]}`;
  return db.$transaction(async (tx) => {
    const duplicates = await tx.receipt.findMany({ where: { sha256 }, orderBy: { createdAt: "asc" } });
    const receipt = await tx.receipt.create({
      data: { fileName: file.name.slice(0, 255), contentType, size: file.bytes.length, sha256, pathname, uploadedById: userId },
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
