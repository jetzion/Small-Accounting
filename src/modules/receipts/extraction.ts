import type { Prisma, PrismaClient, ReceiptExtraction } from "@/generated/prisma/client";
import type { FileStore } from "@/lib/file-store";
import { money } from "@/lib/money";
import { AiError, completeJson, openRouterModel, parseReply, type AiReply } from "@/lib/openrouter";
import { categoryOptions, suggestFromHistory, suggestWithAi, type CategorySuggestion } from "./category-suggestion";
import { checkExtraction, LOW_CONFIDENCE, receiptExtractionSchema, receiptJsonSchema, SYSTEM_PROMPT, type ReceiptExtractionResult } from "./extraction-schema";
import { matchVendor } from "./vendor-match";

/** The AI calls: reading the file, and choosing a category when the vendor has no history. Tests pass fakes. */
export interface ReceiptAi {
  read: (file: { bytes: Uint8Array<ArrayBuffer>; contentType: string }) => Promise<AiReply>;
  choose: (receipt: ReceiptExtractionResult, options: Awaited<ReturnType<typeof categoryOptions>>) => Promise<CategorySuggestion | null>;
}

/** The file as a chat content part: PDFs as files, images as data URLs. HEIC/HEIF cannot be sent. */
export function filePart(bytes: Uint8Array<ArrayBuffer>, contentType: string): unknown {
  const data = `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  if (contentType === "application/pdf") return { type: "file", file: { filename: "receipt.pdf", file_data: data } };
  if (contentType === "image/jpeg" || contentType === "image/png") return { type: "image_url", image_url: { url: data } };
  throw new AiError("AI reading supports PDF, JPG and PNG receipts. Enter this one by hand, or upload it as JPG or PDF.");
}

/** The configured OpenRouter model. */
export const openRouterAi: ReceiptAi = {
  read: ({ bytes, contentType }) =>
    completeJson({
      model: openRouterModel(),
      system: SYSTEM_PROMPT,
      content: [{ type: "text", text: "Read this receipt." }, filePart(bytes, contentType)],
      schemaName: "receipt",
      schema: receiptJsonSchema,
    }),
  choose: suggestWithAi,
};

/**
 * Read the receipt with AI, match its vendor and suggest a category, and record the outcome.
 * Failures are recorded too, with a message to show; nothing else changes, and manual entry
 * stays available.
 */
export async function extractReceipt(db: PrismaClient, store: FileStore, receiptId: string, userId: string, today: Date, ai: ReceiptAi = openRouterAi): Promise<ReceiptExtraction> {
  const receipt = await db.receipt.findUniqueOrThrow({ where: { id: receiptId } });
  const record = { receiptId, createdById: userId, model: openRouterModel() };
  const failed = (error: string, raw: unknown = null, model = record.model) =>
    db.receiptExtraction.create({ data: { ...record, model, status: "failed", error, raw: raw ?? undefined, warnings: [] } });

  const file = await store.get(receipt.pathname);
  if (!file) return failed("The receipt file could not be found in storage.");
  const bytes = new Uint8Array(await new Response(file.stream).arrayBuffer());

  let reply: AiReply;
  try {
    reply = await ai.read({ bytes, contentType: receipt.contentType });
  } catch (e) {
    if (e instanceof AiError) return failed(e.message, e.raw);
    throw e;
  }
  const parsed = receiptExtractionSchema.safeParse(parseReply(reply.content));
  if (!parsed.success) return failed("The AI answer did not have the expected fields. Try again or enter the receipt by hand.", reply.raw, reply.model);

  const result = parsed.data;
  const warnings = [...result.warnings, ...checkExtraction(result, today)];
  const vendor = matchVendor(result.vendorName, await db.vendor.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }));
  const suggestion = await suggestCategory(db, ai, result, vendor?.id ?? null, warnings);
  return db.receiptExtraction.create({
    data: {
      ...record,
      model: reply.model,
      status: "succeeded",
      raw: reply.raw ?? undefined,
      result,
      warnings,
      confidence: money(result.confidence.toFixed(2)),
      vendorId: vendor?.id,
      categoryId: suggestion?.categoryId,
      categorySource: suggestion?.source,
      categoryConfidence: suggestion && money(suggestion.confidence.toFixed(2)),
      categoryReason: suggestion?.reason,
    },
  });
}

/** From the vendor's history, else by AI. A failed or uncertain suggestion adds a warning. */
async function suggestCategory(db: PrismaClient, ai: ReceiptAi, result: ReceiptExtractionResult, vendorId: string | null, warnings: string[]): Promise<CategorySuggestion | null> {
  const options = await categoryOptions(db);
  let suggestion = vendorId ? await suggestFromHistory(db, vendorId, options) : null;
  if (!suggestion) {
    try {
      suggestion = await ai.choose(result, options);
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      warnings.push(`No category suggested: ${e.message}`);
      return null;
    }
  }
  if (!suggestion) warnings.push("No category suggested: choose one.");
  else if (suggestion.confidence < LOW_CONFIDENCE) warnings.push("Low confidence in the suggested category: check it.");
  return suggestion;
}

const withSuggestions = { vendor: { select: { id: true, name: true } }, category: { include: { parent: true } } } as const;

export type ExtractionWithSuggestions = Prisma.ReceiptExtractionGetPayload<{ include: typeof withSuggestions }>;

/** The receipt's most recent reading, if any, with its matched vendor and suggested category. */
export function latestExtraction(db: PrismaClient, receiptId: string): Promise<ExtractionWithSuggestions | null> {
  return db.receiptExtraction.findFirst({ where: { receiptId }, include: withSuggestions, orderBy: { createdAt: "desc" } });
}
