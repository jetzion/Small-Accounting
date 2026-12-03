import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { archiveVendor } from "@/app/(app)/vendors/actions";
import { VendorForm } from "@/components/vendors/vendor-form";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/modules/settings/settings";

async function EditVendor({ params }: { params: PageProps<"/vendors/[id]">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const vendor = await prisma.vendor.findUnique({ where: { id } });
  if (!vendor) notFound();
  const settings = await getSettings(prisma);
  const text = (v: string | null) => v ?? "";
  const archived = vendor.archivedAt !== null;

  return (
    <>
      <div className="flex max-w-2xl items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {vendor.name}
          {archived && <span className="ml-2 text-base font-normal text-muted-foreground">(archived)</span>}
        </h1>
        <form action={archiveVendor.bind(null, id, !archived)}>
          <Button type="submit" variant="outline">
            {archived ? "Restore" : "Archive"}
          </Button>
        </form>
      </div>
      <VendorForm
        id={id}
        defaultTermsDays={settings.defaultTermsDays}
        values={{
          name: vendor.name,
          contactName: text(vendor.contactName),
          email: text(vendor.email),
          phone: text(vendor.phone),
          address: text(vendor.address),
          taxId: text(vendor.taxId),
          termsDays: vendor.termsDays === null ? "" : String(vendor.termsDays),
          notes: text(vendor.notes),
        }}
      />
    </>
  );
}

export default function VendorPage({ params }: PageProps<"/vendors/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense>
        <EditVendor params={params} />
      </Suspense>
    </div>
  );
}
