import { Suspense } from "react";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { todayISO } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { dueDateFor } from "@/modules/sales/invoice-math";
import { invoiceFormData } from "../form-data";

async function NewInvoice() {
  await requireSession();
  const { customers, products, defaultTermsDays } = await invoiceFormData();
  const invoiceDate = todayISO();
  return (
    <InvoiceForm
      id={null}
      customers={customers}
      products={products}
      defaultTermsDays={defaultTermsDays}
      values={{
        customerId: "",
        invoiceDate,
        dueDate: dueDateFor(new Date(invoiceDate), defaultTermsDays).toISOString().slice(0, 10),
        description: "",
        discount: "",
        notes: "",
        items: [],
      }}
    />
  );
}

export default function NewInvoicePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New invoice</h1>
      <Suspense>
        <NewInvoice />
      </Suspense>
    </div>
  );
}
