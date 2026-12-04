import "server-only";
import type { CustomerOption, ProductOption } from "@/components/invoices/invoice-form";
import { prisma } from "@/lib/db";
import { listSalesItems } from "@/modules/sales/sales-items";
import { getSettings } from "@/modules/settings/settings";

/** Active customers (plus `includeId`, the invoice's own customer even if archived), active items, and the default terms. */
export async function invoiceFormData(
  includeId?: string,
): Promise<{ customers: CustomerOption[]; products: ProductOption[]; defaultTermsDays: number }> {
  const [customers, items, settings] = await Promise.all([
    prisma.customer.findMany({
      where: { OR: [{ archivedAt: null }, ...(includeId ? [{ id: includeId }] : [])] },
      select: { id: true, name: true, termsDays: true },
      orderBy: { name: "asc" },
    }),
    listSalesItems(prisma),
    getSettings(prisma),
  ]);
  const products = items.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description ?? "",
    unitPrice: i.unitPrice.toString(),
    units: i.units.toString(),
  }));
  return { customers, products, defaultTermsDays: settings.defaultTermsDays };
}
