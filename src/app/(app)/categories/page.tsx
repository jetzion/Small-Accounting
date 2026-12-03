import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { listCategories } from "@/modules/purchases/categories";

async function CategoryList() {
  await requireSession();
  const categories = await listCategories(prisma);
  if (categories.length === 0) {
    return <p className="text-muted-foreground">No categories yet. Import your list or add them one at a time.</p>;
  }
  return (
    <table className="w-full max-w-4xl text-sm">
      <thead className="border-b text-left text-muted-foreground">
        <tr>
          <th className="py-2 font-medium">Category</th>
          <th className="py-2 font-medium">Expense account</th>
          <th className="py-2 font-medium">Description</th>
        </tr>
      </thead>
      <tbody>
        {categories.map((c) => (
          <tr key={c.id} className="border-b">
            <td className={c.parentId ? "py-2 pl-6" : "py-2"}>
              <Link href={`/categories/${c.id}`} className={c.parentId ? "hover:underline" : "font-medium hover:underline"}>
                {c.name}
              </Link>
              {!c.isActive && <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>}
              {c.isActive && c.parent && !c.parent.isActive && <span className="ml-2 text-xs text-muted-foreground">(parent inactive)</span>}
            </td>
            <td className="py-2">
              {c.ledgerAccount.code} {c.ledgerAccount.name}
            </td>
            <td className="py-2 text-muted-foreground">{c.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function CategoriesPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-4xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Expense categories</h1>
        <div className="flex gap-2">
          <Link href="/categories/import" className={buttonVariants({ variant: "outline" })}>
            Import
          </Link>
          <Link href="/categories/new" className={buttonVariants()}>
            New category
          </Link>
        </div>
      </div>
      <Suspense>
        <CategoryList />
      </Suspense>
    </div>
  );
}
