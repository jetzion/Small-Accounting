import "server-only";
import { prisma } from "@/lib/db";
import { expenseAccounts } from "@/modules/purchases/categories";

/** Top-level categories a category can be placed under (not itself). */
export async function parentOptions(excludeId?: string) {
  const parents = await prisma.expenseCategory.findMany({
    where: { parentId: null, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    orderBy: { name: "asc" },
  });
  return parents.map((p) => ({ value: p.id, label: p.isActive ? p.name : `${p.name} (inactive)` }));
}

export async function accountOptions() {
  return (await expenseAccounts(prisma)).map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }));
}
