import { Suspense } from "react";
import { CategoryImport } from "@/components/categories/category-import";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { importContext } from "@/modules/purchases/categories";

async function Import() {
  await requireSession();
  const ctx = await importContext(prisma);
  return <CategoryImport ctx={ctx} accounts={ctx.accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} />;
}

export default function ImportCategoriesPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Import expense categories</h1>
      <Suspense>
        <Import />
      </Suspense>
    </div>
  );
}
