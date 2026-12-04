import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { listSalesItems } from "@/modules/sales/sales-items";

async function ItemList({ searchParams }: { searchParams: PageProps<"/items">["searchParams"] }) {
  await requireSession();
  const showArchived = (await searchParams).archived === "1";
  const items = await listSalesItems(prisma, { includeArchived: showArchived });
  return (
    <>
      <Link href={showArchived ? "/items" : "/items?archived=1"} className="text-sm text-muted-foreground underline">
        {showArchived ? "Hide archived" : "Show archived"}
      </Link>
      {items.length === 0 ? (
        <p className="text-muted-foreground">No items yet. Add the products and services you sell to pick them on invoices.</p>
      ) : (
        <table className="w-full max-w-4xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Product or service</th>
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 text-right font-medium">Unit price</th>
              <th className="py-2 text-right font-medium">Units</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b">
                <td className="py-2">
                  <Link href={`/items/${i.id}`} className="font-medium hover:underline">
                    {i.name}
                  </Link>
                  {i.archivedAt && <span className="ml-2 text-xs text-muted-foreground">(archived)</span>}
                </td>
                <td className="py-2 text-muted-foreground">{i.description}</td>
                <td className="py-2 text-right tabular-nums">{formatUSD(i.unitPrice)}</td>
                <td className="py-2 text-right tabular-nums">{i.units.toString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function ItemsPage({ searchParams }: PageProps<"/items">) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-4xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Items</h1>
        <Link href="/items/new" className={buttonVariants()}>
          New item
        </Link>
      </div>
      <Suspense>
        <ItemList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
