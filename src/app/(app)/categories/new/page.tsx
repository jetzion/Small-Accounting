import { Suspense } from "react";
import { CategoryForm } from "@/components/categories/category-form";
import { requireSession } from "@/lib/session";
import { accountOptions, parentOptions } from "../options";

async function NewCategory() {
  await requireSession();
  const accounts = await accountOptions();
  return (
    <CategoryForm
      id={null}
      values={{ name: "", parentId: "", description: "", ledgerAccountId: accounts[0]?.value ?? "" }}
      parents={await parentOptions()}
      accounts={accounts}
    />
  );
}

export default function NewCategoryPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New category</h1>
      <Suspense>
        <NewCategory />
      </Suspense>
    </div>
  );
}
