import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { archiveItem } from "@/app/(app)/items/actions";
import { ItemForm } from "@/components/items/item-form";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";

async function EditItem({ params }: { params: PageProps<"/items/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const item = await prisma.salesItem.findUnique({ where: { id } });
  if (!item) notFound();
  const archived = item.archivedAt !== null;

  return (
    <>
      <div className="flex max-w-2xl items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {item.name}
          {archived && <span className="ml-2 text-base font-normal text-muted-foreground">(archived)</span>}
        </h1>
        <form action={archiveItem.bind(null, id, !archived)}>
          <Button type="submit" variant="outline">
            {archived ? "Restore" : "Archive"}
          </Button>
        </form>
      </div>
      <p className="max-w-2xl text-sm text-muted-foreground">Changes apply to new invoice lines. Invoices already written keep their prices.</p>
      <ItemForm
        id={id}
        values={{ name: item.name, description: item.description ?? "", unitPrice: item.unitPrice.toString(), units: item.units.toString() }}
      />
    </>
  );
}

export default function ItemPage({ params }: PageProps<"/items/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense>
        <EditItem params={params} />
      </Suspense>
    </div>
  );
}
