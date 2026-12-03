import type { PrismaClient, ReceiptExtraction } from "@/generated/prisma/client";
import type { FileStore } from "@/lib/file-store";
import { money } from "@/lib/money";
import { AiError, completeJson, openRouterModel, type AiReply } from "@/lib/openrouter";
import { checkExtraction, receiptExtractionSchema, receiptJsonSchema, SYSTEM_PROMPT } from "./extraction-schema";

/** Reads one receipt file with an AI model. Tests pass a fake. */
export type ReceiptReader = (file: { bytes: Uint8Array<ArrayBuffer>; contentType: string }) => Promise<AiReply>;

/** The file as a chat content part: PDFs as files, images as data URLs. HEIC/HEIF cannot be sent. */
export function filePart(bytes: Uint8Array<ArrayBuffer>, contentType: string): unknown {
  const data = `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  if (contentType === "application/pdf") return { type: "file", file: { filename: "receipt.pdf", file_data: data } };
  if (contentType === "image/jpeg" || contentType === "image/png") return { type: "image_url", image_url: { url: data } };
  throw new AiError("AI reading supports PDF, JPG and PNG receipts. Enter this one by hand, or upload it as JPG or PDF.");
}

/** The parsed JSON, or undefined when the text is not JSON (the schema check then fails). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Read with the configured OpenRouter model. */
export const readWithOpenRouter: ReceiptReader = ({ bytes, contentType }) =>
  completeJson({
    model: openRouterModel(),
    system: SYSTEM_PROMPT,
    content: [{ type: "text", text: "Read this receipt." }, filePart(bytes, contentType)],
    schemaName: "receipt",
    schema: receiptJsonSchema,
  });

/**
 * Read the receipt with AI and record the outcome. Failures are recorded too, with a
 * message to show; nothing else changes, and manual entry stays available.
 */
export async function extractReceipt(db: PrismaClient, store: FileStore, receiptId: string, userId: string, today: Date, read: ReceiptReader = readWithOpenRouter): Promise<ReceiptExtraction> {
  const receipt = await db.receipt.findUniqueOrThrow({ where: { id: receiptId } });
  const record = { receiptId, createdById: userId, model: openRouterModel() };
  const failed = (error: string, raw: unknown = null, model = record.model) =>
    db.receiptExtraction.create({ data: { ...record, model, status: "failed", error, raw: raw ?? undefined, warnings: [] } });

  const file = await store.get(receipt.pathname);
  if (!file) return failed("The receipt file could not be found in storage.");
  const bytes = new Uint8Array(await new Response(file.stream).arrayBuffer());

  let reply: AiReply;
  try {
    reply = await read({ bytes, contentType: receipt.contentType });
  } catch (e) {
    if (e instanceof AiError) return failed(e.message, e.raw);
    throw e;
  }
  const parsed = receiptExtractionSchema.safeParse(parseJson(reply.content));
  if (!parsed.success) return failed("The AI answer did not have the expected fields. Try again or enter the receipt by hand.", reply.raw, reply.model);

  const result = parsed.data;
  return db.receiptExtraction.create({
    data: {
      ...record,
      model: reply.model,
      status: "succeeded",
      raw: reply.raw ?? undefined,
      result,
      warnings: [...result.warnings, ...checkExtraction(result, today)],
      confidence: money(result.confidence.toFixed(2)),
    },
  });
}

/** The receipt's most recent reading, if any. */
export function latestExtraction(db: PrismaClient, receiptId: string): Promise<ReceiptExtraction | null> {
  return db.receiptExtraction.findFirst({ where: { receiptId }, orderBy: { createdAt: "desc" } });
}
