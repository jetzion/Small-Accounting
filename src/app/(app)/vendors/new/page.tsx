import { Suspense } from "react";
import { VendorForm, EMPTY_CUSTOMER } from "@/components/vendors/vendor-form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/modules/settings/settings";

async function NewVendor() {
  await requireSession();
  const settings = await getSettings(prisma);
  return <VendorForm id={null} values={EMPTY_CUSTOMER} defaultTermsDays={settings.defaultTermsDays} />;
}

export default function NewVendorPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New vendor</h1>
      <Suspense>
        <NewVendor />
      </Suspense>
    </div>
  );
}
