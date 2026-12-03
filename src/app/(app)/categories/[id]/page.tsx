import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { CategoryForm } from "@/components/categories/category-form";
import { CategoryActiveButton } from "@/components/categories/category-active-button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { accountOptions, parentOptions } from "../options";

async function EditCategory({ params }: { params: PageProps<"/categories/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const category = await prisma.expenseCategory.findUnique({ where: { id }, include: { parent: true, _count: { select: { expenses: true, billItems: true } } } });
  if (!category) notFound();
  const { expenses, billItems } = category._count;

  return (
    <>
      <div className="flex max-w-2xl items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {category.name}
          {!category.isActive && <span className="ml-2 text-base font-normal text-muted-foreground">(inactive)</span>}
        </h1>
        <CategoryActiveButton id={id} isActive={category.isActive} />
      </div>
      <p className="text-sm text-muted-foreground">
        Changing the expense account affects payments posted from now on; past entries stay where they are.
        Used on {expenses} {expenses === 1 ? "expense" : "expenses"} and {billItems} bill {billItems === 1 ? "line" : "lines"}.{" "}
        {expenses > 0 && (
          <Link href={`/expenses?category=${id}`} className="underline">
            See its expenses
          </Link>
        )}
        {category.isActive && category.parent && !category.parent.isActive && ` Hidden from pickers while its parent, ${category.parent.name}, is inactive.`}
      </p>
      <CategoryForm
        id={id}
        values={{
          name: category.name,
          parentId: category.parentId ?? "",
          description: category.description ?? "",
          ledgerAccountId: category.ledgerAccountId,
        }}
        parents={await parentOptions(id)}
        accounts={await accountOptions()}
      />
    </>
  );
}

export default function CategoryPage({ params }: PageProps<"/categories/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense>
        <EditCategory params={params} />
      </Suspense>
    </div>
  );
}
