import { Suspense } from "react";
import { CustomerForm, EMPTY_CUSTOMER } from "@/components/customers/customer-form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/modules/settings/settings";

async function NewCustomer() {
  await requireSession();
  const settings = await getSettings(prisma);
  return <CustomerForm id={null} values={EMPTY_CUSTOMER} defaultTermsDays={settings.defaultTermsDays} />;
}

export default function NewCustomerPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New customer</h1>
      <Suspense>
        <NewCustomer />
      </Suspense>
    </div>
  );
}
