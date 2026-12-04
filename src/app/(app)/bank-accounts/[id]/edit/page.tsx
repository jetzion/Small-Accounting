import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BankAccountDetailsForm, OpeningBalanceForm } from "@/components/banking/bank-account-details-form";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { ledgerTypeFor } from "@/modules/banking/accounts";

async function EditAccount({ params }: { params: PageProps<"/bank-accounts/[id]/edit">["params"] }) {
  await requireSession();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const account = await prisma.bankAccount.findUnique({ where: { id } });
  if (!account) notFound();
  const owed = ledgerTypeFor(account.kind) === "LIABILITY";
  return (
    <>
      <BankAccountDetailsForm id={id} values={{ name: account.name, institution: account.institution ?? "", description: account.description ?? "" }} />
      <section className="flex flex-col gap-3 border-t pt-6">
        <h2 className="text-lg font-semibold">Opening balance</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {formatUSD(account.openingBalance)}
          {owed ? " owed" : ""} on {formatDate(account.openingBalanceDate)}. If that was wrong, enter the right figure: the difference is posted on{" "}
          {formatDate(account.openingBalanceDate)} as an opening balance correction, so every balance from then on is corrected.
        </p>
        <OpeningBalanceForm id={id} current={account.openingBalance.toFixed(2)} owed={owed} />
      </section>
    </>
  );
}

export default function EditBankAccountPage({ params }: PageProps<"/bank-accounts/[id]/edit">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit account</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">The type is fixed once the account is created.</p>
      <Suspense>
        <EditAccount params={params} />
      </Suspense>
    </div>
  );
}
