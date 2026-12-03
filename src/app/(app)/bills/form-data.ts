import "server-only";
import type { CategoryOption, VendorOption } from "@/components/bills/bill-form";
import { prisma } from "@/lib/db";
import { isUsable, listCategories } from "@/modules/purchases/categories";
import { getSettings } from "@/modules/settings/settings";

/**
 * Active vendors and categories for the bill form, plus the bill's own vendor
 * and categories even if archived or inactive since, and the default terms.
 */
export async function billFormData(bill?: { vendorId: string; categoryIds: string[] }): Promise<{
  vendors: VendorOption[];
  categories: CategoryOption[];
  defaultTermsDays: number;
}> {
  const [vendors, categories, settings] = await Promise.all([
    prisma.vendor.findMany({
      where: { OR: [{ archivedAt: null }, ...(bill ? [{ id: bill.vendorId }] : [])] },
      select: { id: true, name: true, termsDays: true },
      orderBy: { name: "asc" },
    }),
    listCategories(prisma),
    getSettings(prisma),
  ]);
  return {
    vendors,
    categories: categories
      .filter((c) => isUsable(c) || bill?.categoryIds.includes(c.id))
      .map((c) => ({ id: c.id, label: c.parent ? `${c.parent.name} > ${c.name}` : c.name })),
    defaultTermsDays: settings.defaultTermsDays,
  };
}
