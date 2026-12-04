import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceForm } from "@/components/invoices/invoice-form";
import { toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { invoiceFormData } from "../../form-data";

async function EditInvoice({ params }: { params: PageProps<"/invoices/[id]/edit">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } } } });
  if (!invoice) notFound();
  if (invoice.status !== "draft") redirect(`/invoices/${id}`);
  const { customers, products, defaultTermsDays } = await invoiceFormData(invoice.customerId);
  return (
    <InvoiceForm
      id={id}
      customers={customers}
      products={products}
      defaultTermsDays={defaultTermsDays}
      values={{
        customerId: invoice.customerId,
        invoiceDate: toISODate(invoice.invoiceDate),
        dueDate: toISODate(invoice.dueDate),
        description: invoice.description ?? "",
        discount: invoice.discount.isZero() ? "" : invoice.discount.toFixed(2),
        notes: invoice.notes ?? "",
        items: invoice.items.map((i) => ({
          description: i.description,
          quantity: i.quantity.toString(),
          unitPrice: i.unitPrice.toString(),
          unit: i.unit ?? "",
        })),
      }}
    />
  );
}

export default function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit draft invoice</h1>
      <Suspense>
        <EditInvoice params={params} />
      </Suspense>
    </div>
  );
}
