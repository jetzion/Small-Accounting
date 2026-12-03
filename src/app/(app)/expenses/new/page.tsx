import { Suspense } from "react";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { todayISO } from "@/lib/dates";
import { requireSession } from "@/lib/session";
import { expenseFormData } from "../form-data";

async function NewExpense() {
  await requireSession();
  const { options, defaultAccountId } = await expenseFormData();
  const values = { expenseDate: todayISO(), vendorId: "", description: "", categoryId: "", amount: "", method: "card", bankAccountId: defaultAccountId, reference: "", notes: "" };
  return <ExpenseForm id={null} values={values} options={options} />;
}

export default function NewExpensePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New expense</h1>
      <Suspense>
        <NewExpense />
      </Suspense>
    </div>
  );
}
