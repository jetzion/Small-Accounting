import { Suspense } from "react";
import { BillForm } from "@/components/bills/bill-form";
import { todayISO } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { dueDateFor } from "@/modules/sales/invoice-math";
import { billFormData } from "../form-data";

async function NewBill() {
  await requireSession();
  const { vendors, categories, defaultTermsDays } = await billFormData();
  const billDate = todayISO();
  return (
    <BillForm
      id={null}
      vendors={vendors}
      categories={categories}
      defaultTermsDays={defaultTermsDays}
      values={{
        vendorId: "",
        billNumber: "",
        billDate,
        dueDate: dueDateFor(new Date(billDate), defaultTermsDays).toISOString().slice(0, 10),
        description: "",
        notes: "",
        items: [],
      }}
    />
  );
}

export default function NewBillPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New bill</h1>
      <Suspense>
        <NewBill />
      </Suspense>
    </div>
  );
}
