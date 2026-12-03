import "server-only";
import type { CustomerOption } from "@/components/invoices/invoice-form";
import { prisma } from "@/lib/db";
import { getSettings } from "@/modules/settings/settings";

/** Active customers (plus `includeId`, the invoice's own customer even if archived) and the default terms. */
export async function invoiceFormData(includeId?: string): Promise<{ customers: CustomerOption[]; defaultTermsDays: number }> {
  const [customers, settings] = await Promise.all([
    prisma.customer.findMany({
      where: { OR: [{ archivedAt: null }, ...(includeId ? [{ id: includeId }] : [])] },
      select: { id: true, name: true, termsDays: true },
      orderBy: { name: "asc" },
    }),
    getSettings(prisma),
  ]);
  return { customers, defaultTermsDays: settings.defaultTermsDays };
}
