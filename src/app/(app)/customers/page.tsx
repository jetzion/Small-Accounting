import Link from "next/link";
import { Suspense } from "react";
import { SearchBox } from "@/components/forms/search-box";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { listCustomers } from "@/modules/sales/customers";

async function CustomerList({ searchParams }: { searchParams: PageProps<"/customers">["searchParams"] }) {
  await requireSession();
  const params = await searchParams;
  const showArchived = params.archived === "1";
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const customers = await listCustomers(prisma, { includeArchived: showArchived, q: q || undefined });
  const toggle = new URLSearchParams({ ...(showArchived ? {} : { archived: "1" }), ...(q ? { q } : {}) });
  return (
    <>
      <div className="flex max-w-4xl items-center justify-between gap-4">
        <SearchBox path="/customers" q={q} keep={showArchived ? { archived: "1" } : {}} placeholder="Name, contact, email, or phone" />
        <Link href={`/customers?${toggle}`} className="text-sm text-muted-foreground underline">
          {showArchived ? "Hide archived" : "Show archived"}
        </Link>
      </div>
      {customers.length === 0 ? (
        <p className="text-muted-foreground">{q ? "No customers match your search." : "No customers yet."}</p>
      ) : (
        <table className="w-full max-w-4xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Name</th>
              <th className="py-2 font-medium">Contact</th>
              <th className="py-2 font-medium">Email</th>
              <th className="py-2 font-medium">Phone</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="py-2">
                  <Link href={`/customers/${c.id}`} className="font-medium hover:underline">
                    {c.name}
                  </Link>
                  {c.archivedAt && <span className="ml-2 text-xs text-muted-foreground">(archived)</span>}
                </td>
                <td className="py-2">{c.contactName}</td>
                <td className="py-2">{c.email}</td>
                <td className="py-2">{c.phone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function CustomersPage({ searchParams }: PageProps<"/customers">) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-4xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Customers</h1>
        <Link href="/customers/new" className={buttonVariants()}>
          New customer
        </Link>
      </div>
      <Suspense>
        <CustomerList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
