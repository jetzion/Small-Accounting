import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { CategoryForm } from "@/components/categories/category-form";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { setCategoryActiveAction } from "../actions";
import { accountOptions, parentOptions } from "../options";

async function EditCategory({ params }: { params: PageProps<"/categories/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const category = await prisma.expenseCategory.findUnique({ where: { id } });
  if (!category) notFound();

  return (
    <>
      <div className="flex max-w-2xl items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {category.name}
          {!category.isActive && <span className="ml-2 text-base font-normal text-muted-foreground">(inactive)</span>}
        </h1>
        <form action={setCategoryActiveAction.bind(null, id, !category.isActive)}>
          <Button type="submit" variant="outline">
            {category.isActive ? "Deactivate" : "Reactivate"}
          </Button>
        </form>
      </div>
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
