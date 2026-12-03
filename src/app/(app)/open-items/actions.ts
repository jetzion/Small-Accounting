"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { MAX_ROWS, type ImportProblem } from "@/lib/import-table";
import { requireSession } from "@/lib/session";
import { importOpenItems, OpenItemError } from "@/modules/golive/open-items";

const column = z.number().int().min(0).max(200).nullable();
const importSchema = z.object({
  kind: z.enum(["invoice", "bill"]),
  table: z.array(z.array(z.string().max(1000)).max(200)).min(2).max(MAX_ROWS + 1),
  mapping: z.object({ party: column, number: column, date: column, dueDate: column, total: column, paid: column, category: column, description: column }),
  defaultCategoryId: z.uuid().nullable(),
});

/**
 * Import the open invoices or bills the browser read. The server checks the
 * file again against current records; with any error nothing is created.
 */
export async function importOpenItemsAction(input: z.input<typeof importSchema>): Promise<{ errors: ImportProblem[] }> {
  const { user } = await requireSession();
  const { kind, table, mapping, defaultCategoryId } = importSchema.parse(input);
  try {
    const plan = await importOpenItems(prisma, kind, table, mapping, defaultCategoryId, user.id);
    if (plan.errors.length) return { errors: plan.errors };
  } catch (e) {
    if (e instanceof OpenItemError) return { errors: [{ line: 0, message: e.message }] };
    throw e;
  }
  redirect(kind === "invoice" ? "/invoices" : "/bills");
}
