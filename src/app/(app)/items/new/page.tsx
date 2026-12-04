import { Suspense } from "react";
import { EMPTY_ITEM, ItemForm } from "@/components/items/item-form";
import { requireSession } from "@/lib/session";

async function NewItem() {
  await requireSession();
  return <ItemForm id={null} values={EMPTY_ITEM} />;
}

export default function NewItemPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New item</h1>
      <Suspense>
        <NewItem />
      </Suspense>
    </div>
  );
}
