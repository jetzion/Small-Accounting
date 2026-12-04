import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { toISODate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { PAID_BY_OWNER } from "@/modules/purchases/paid-by-owner";
import { expenseFormData } from "../../form-data";

async function EditExpense({ params }: { params: PageProps<"/expenses/[id]/edit">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const expense = await prisma.expense.findUnique({ where: { id } });
  if (!expense) notFound();
  if (expense.status === "void") redirect(`/expenses/${id}`);
  const posted = expense.status === "posted";
  const { options } = await expenseFormData(expense);
  const values = {
    expenseDate: toISODate(expense.expenseDate),
    vendorId: expense.vendorId ?? "",
    description: expense.description,
    categoryId: expense.categoryId,
    amount: expense.amount.toFixed(2),
    method: expense.method,
    bankAccountId: expense.bankAccountId ?? PAID_BY_OWNER,
    reference: expense.reference ?? "",
    notes: expense.notes ?? "",
  };
  return (
    <>
      <h1 className="text-2xl font-semibold">{posted ? "Correct expense" : "Edit draft expense"}</h1>
      {posted && (
        <p className="max-w-3xl text-sm text-muted-foreground">
          Saving changes this posted expense and its ledger entry in place. The audit log keeps what it was.
        </p>
      )}
      <ExpenseForm id={id} values={values} options={options} posted={posted} />
    </>
  );
}

export default function EditExpensePage({ params }: PageProps<"/expenses/[id]/edit">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense>
        <EditExpense params={params} />
      </Suspense>
    </div>
  );
}
