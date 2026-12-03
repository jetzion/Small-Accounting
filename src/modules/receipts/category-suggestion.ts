import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { completeJson, openRouterModel, parseReply } from "@/lib/openrouter";
import { usableCategory } from "@/modules/purchases/categories";
import type { ReceiptExtractionResult } from "./extraction-schema";

/** Suggesting an expense category for a receipt: from the vendor's history, else by AI from the active categories. */

export interface CategorySuggestion {
  categoryId: string;
  source: "history" | "ai";
  /** 0 to 1. */
  confidence: number;
  reason: string;
}

export interface CategoryOption {
  id: string;
  /** "Parent > Name" for subcategories. */
  label: string;
  description: string | null;
}

/** Categories an expense may use, labelled with their parent. */
export async function categoryOptions(db: PrismaClient): Promise<CategoryOption[]> {
  const categories = await db.expenseCategory.findMany({ where: usableCategory, include: { parent: true } });
  return categories
    .map((c) => ({ id: c.id, label: c.parent ? `${c.parent.name} > ${c.name}` : c.name, description: c.description }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The usable category most used for this vendor's posted expenses and open bill lines.
 * Confidence is its share of those uses, scaled by n/(n+1) so that little history
 * stays uncertain: one earlier use gives 0.5, three of three 0.75, nine of nine 0.9.
 */
export async function suggestFromHistory(db: PrismaClient, vendorId: string, usable: CategoryOption[]): Promise<CategorySuggestion | null> {
  const [expenses, items] = await Promise.all([
    db.expense.findMany({ where: { vendorId, status: "posted" }, select: { categoryId: true } }),
    db.vendorBillItem.findMany({ where: { bill: { vendorId, status: "open" } }, select: { categoryId: true } }),
  ]);
  const ids = new Set(usable.map((c) => c.id));
  const uses = [...expenses, ...items].map((u) => u.categoryId).filter((id) => ids.has(id));
  if (uses.length === 0) return null;

  const counts = new Map<string, number>();
  for (const id of uses) counts.set(id, (counts.get(id) ?? 0) + 1);
  const [categoryId, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const n = uses.length;
  return {
    categoryId,
    source: "history",
    confidence: Number(((count / n) * (n / (n + 1))).toFixed(2)),
    reason: `Used for ${count} of ${n} earlier expenses and bill lines from this vendor.`,
  };
}

const SYSTEM_PROMPT = `You choose the expense category for a small business's receipt.
Choose only from the categories listed, by id. If none fits, answer null.
Give your confidence from 0 to 1 and a one-sentence reason.`;

/** Ask the model to pick one of `options` for the receipt. Only the receipt's text fields are sent, not the file. */
export async function suggestWithAi(receipt: ReceiptExtractionResult, options: CategoryOption[]): Promise<CategorySuggestion | null> {
  if (options.length === 0) return null;
  const schema = z.strictObject({
    categoryId: z.enum(options.map((o) => o.id) as [string, ...string[]]).nullable(),
    confidence: z.number().min(0).max(1),
    reason: z.string(),
  });
  const facts = {
    vendor: receipt.vendorName,
    description: receipt.description,
    items: receipt.lineItems.map((i) => i.description),
    total: receipt.totalAmount,
  };
  const list = options.map((o) => `${o.id} | ${o.label}${o.description ? ` | ${o.description}` : ""}`).join("\n");
  const reply = await completeJson({
    model: openRouterModel(),
    system: SYSTEM_PROMPT,
    content: [{ type: "text", text: `Receipt:\n${JSON.stringify(facts)}\n\nCategories (id | name | description):\n${list}` }],
    schemaName: "category",
    schema: z.toJSONSchema(schema, { target: "draft-2020-12" }),
  });
  const parsed = schema.safeParse(parseReply(reply.content));
  if (!parsed.success || parsed.data.categoryId === null) return null;
  return { categoryId: parsed.data.categoryId, source: "ai", confidence: Number(parsed.data.confidence.toFixed(2)), reason: parsed.data.reason };
}
