import { Suspense } from "react";
import { BankAccountForm } from "@/components/banking/bank-account-form";
import { todayISO } from "@/lib/dates";
import { requireSession } from "@/lib/session";

async function NewBankAccount() {
  await requireSession();
  return <BankAccountForm today={todayISO()} />;
}

export default function NewBankAccountPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New bank account</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Use the balance on your statement for the opening date. For a credit card or loan, enter what you owe.
      </p>
      <Suspense>
        <NewBankAccount />
      </Suspense>
    </div>
  );
}
