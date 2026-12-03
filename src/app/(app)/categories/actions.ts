"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { FieldErrors } from "@/components/forms/field";
import { prisma } from "@/lib/db";
import { submittedValues } from "@/lib/form";
import { requireSession } from "@/lib/session";
import { CategoryError, categorySchema, createCategory, importCategories, setCategoryActive, updateCategory } from "@/modules/purchases/categories";
import { MAX_ROWS } from "@/lib/import-table";
import type { ImportPlan } from "@/modules/purchases/category-import";

export interface SaveCategoryState {
  fieldErrors?: FieldErrors;
  formError?: string;
  values?: Record<string, string>;
}

/** Create (id null) or update a category, then return to the list. */
export async function saveCategory(id: string | null, _prev: SaveCategoryState, formData: FormData): Promise<SaveCategoryState> {
  const { user } = await requireSession();
  const values = submittedValues(formData);
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  try {
    if (id) await updateCategory(prisma, z.uuid().parse(id), parsed.data, user.id);
    else await createCategory(prisma, parsed.data, user.id);
  } catch (e) {
    if (e instanceof CategoryError) return { formError: e.message, values };
    throw e;
  }
  redirect("/categories");
}

export interface CategoryActiveState {
  error?: string;
}

/** Deactivate or reactivate a category, then reload its page. A refusal comes back as `error`. */
export async function setCategoryActiveAction(id: string, isActive: boolean): Promise<CategoryActiveState> {
  const { user } = await requireSession();
  const categoryId = z.uuid().parse(id);
  try {
    await setCategoryActive(prisma, categoryId, isActive, user.id);
  } catch (e) {
    if (e instanceof CategoryError) return { error: e.message };
    throw e;
  }
  redirect(`/categories/${categoryId}`);
}

const column = z.number().int().min(0).max(200).nullable();
const importSchema = z.object({
  table: z.array(z.array(z.string().max(1000)).max(200)).min(2).max(MAX_ROWS + 1),
  mapping: z.object({ name: column, parent: column, description: column, account: column }),
  defaultAccountId: z.uuid().nullable(),
  hasHeader: z.boolean(),
});

/**
 * Import the file the browser read. The server checks it again against the
 * current categories; with any error nothing is created and the errors come back.
 */
export async function importCategoriesAction(input: z.input<typeof importSchema>): Promise<{ errors: ImportPlan["errors"] }> {
  const { user } = await requireSession();
  const { table, mapping, defaultAccountId, hasHeader } = importSchema.parse(input);
  if (mapping.name === null) return { errors: [{ line: 1, message: "Choose the column with category names." }] };
  try {
    const plan = await importCategories(prisma, table, mapping, defaultAccountId, user.id, hasHeader);
    if (plan.errors.length) return { errors: plan.errors };
  } catch (e) {
    if (e instanceof CategoryError) return { errors: [{ line: 0, message: e.message }] };
    throw e;
  }
  redirect("/categories");
}
