import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BillForm } from "@/components/bills/bill-form";
import { toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { billFormData } from "../../form-data";

async function EditBill({ params }: { params: PageProps<"/bills/[id]/edit">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const bill = await prisma.vendorBill.findUnique({ where: { id }, include: { items: { orderBy: { position: "asc" } } } });
  if (!bill) notFound();
  if (bill.status !== "draft") redirect(`/bills/${id}`);
  const { vendors, categories, defaultTermsDays } = await billFormData({ vendorId: bill.vendorId, categoryIds: bill.items.map((i) => i.categoryId) });
  return (
    <BillForm
      id={id}
      vendors={vendors}
      categories={categories}
      defaultTermsDays={defaultTermsDays}
      values={{
        vendorId: bill.vendorId,
        billNumber: bill.billNumber ?? "",
        billDate: toISODate(bill.billDate),
        dueDate: toISODate(bill.dueDate),
        description: bill.description ?? "",
        notes: bill.notes ?? "",
        items: bill.items.map((i) => ({ description: i.description, categoryId: i.categoryId, amount: i.amount.toFixed(2) })),
      }}
    />
  );
}

export default function EditBillPage({ params }: PageProps<"/bills/[id]/edit">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit draft bill</h1>
      <Suspense>
        <EditBill params={params} />
      </Suspense>
    </div>
  );
}
