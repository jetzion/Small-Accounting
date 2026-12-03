import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { archiveCustomer } from "@/app/(app)/customers/actions";
import { CustomerForm } from "@/components/customers/customer-form";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/modules/settings/settings";

async function EditCustomer({ params }: { params: PageProps<"/customers/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer) notFound();
  const settings = await getSettings(prisma);
  const text = (v: string | null) => v ?? "";
  const archived = customer.archivedAt !== null;

  return (
    <>
      <div className="flex max-w-2xl items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {customer.name}
          {archived && <span className="ml-2 text-base font-normal text-muted-foreground">(archived)</span>}
        </h1>
        <form action={archiveCustomer.bind(null, id, !archived)}>
          <Button type="submit" variant="outline">
            {archived ? "Restore" : "Archive"}
          </Button>
        </form>
      </div>
      <CustomerForm
        id={id}
        defaultTermsDays={settings.defaultTermsDays}
        values={{
          type: customer.type,
          name: customer.name,
          contactName: text(customer.contactName),
          email: text(customer.email),
          phone: text(customer.phone),
          billingAddress: text(customer.billingAddress),
          taxId: text(customer.taxId),
          termsDays: customer.termsDays === null ? "" : String(customer.termsDays),
          notes: text(customer.notes),
        }}
      />
    </>
  );
}

export default function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense>
        <EditCustomer params={params} />
      </Suspense>
    </div>
  );
}
